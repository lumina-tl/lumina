"""FLUX.2 Klein 4B ONNX runtime and model-file lifecycle."""
from __future__ import annotations

import json
import os
import time
import urllib.request
from pathlib import Path
from typing import Any, Callable, Protocol

from utils.download import DownloadCancelled, is_cancelled
from utils.logger import log
from . import config

ProgressCallback = Callable[[int, int, int], None] | None

class InferenceSession(Protocol):
    def run(
        self,
        output_names: list[str] | None,
        input_feed: dict[str, Any],
        run_options: Any = None,
    ) -> list[Any]: ...

    def get_providers(self) -> list[str]: ...


def _models_root() -> Path:
    return Path(os.environ.get("LUMINA_MODEL_DIR", Path(__file__).resolve().parents[4] / "models"))


def _max_crop_pixels() -> int:
    raw = os.environ.get("LUMINA_GENERATIVE_FILL_MAX_PIXELS", "").strip()
    try:
        limit = int(raw) if raw else 512 * 512
    except ValueError:
        raise ValueError("LUMINA_GENERATIVE_FILL_MAX_PIXELS must be a positive integer") from None
    if limit <= 0:
        raise ValueError("LUMINA_GENERATIVE_FILL_MAX_PIXELS must be a positive integer")
    return limit


class Flux2Klein4BModel:
    name = config.NAME
    model_id = config.MODEL_ID
    prefer = config.PREFER

    def __init__(self) -> None:
        self._sessions: dict[str, InferenceSession] = {}
        self._tokenizer = None
        self._scheduler = None
        self._vae_stats = None

    @property
    def model_dir(self) -> Path:
        return _models_root() / config.MODEL_DIR_NAME

    def is_ready(self) -> bool:
        return Path(__file__).with_name(config.SIDECAR_STATS).is_file() and all(
            (self.model_dir / path).is_file() for path in config.REQUIRED_FILES
        )

    def size(self) -> int | None:
        if not self.is_ready():
            return None
        return sum((self.model_dir / path).stat().st_size for path in config.REQUIRED_FILES)

    def download(self, progress_callback: ProgressCallback = None) -> None:
        pending = [(repo, name) for repo, name in config.DOWNLOAD_FILES if not (self.model_dir / name).is_file()]
        if not pending:
            return
        self.model_dir.mkdir(parents=True, exist_ok=True)
        jobs = []
        total = 0
        for repo, name in pending:
            if is_cancelled():
                raise DownloadCancelled()
            url = f"https://huggingface.co/{repo}/resolve/main/{name}?download=true"
            size = -1
            try:
                req = urllib.request.Request(url, method="HEAD", headers={"User-Agent": "Lumina/0.1"})
                with urllib.request.urlopen(req, timeout=15) as response:
                    size = int(response.headers.get("Content-Length", -1))
            except Exception:
                pass
            jobs.append((url, name, size))
            if size > 0:
                total += size
        done = 0
        for url, name, expected in jobs:
            if is_cancelled():
                raise DownloadCancelled()
            dest = self.model_dir / name
            dest.parent.mkdir(parents=True, exist_ok=True)
            part = dest.with_suffix(dest.suffix + ".part")
            try:
                req = urllib.request.Request(url, headers={"User-Agent": "Lumina/0.1"})
                with urllib.request.urlopen(req, timeout=60) as response, part.open("wb") as output:
                    length = int(response.headers.get("Content-Length", -1))
                    if length > 0 and expected <= 0:
                        total += length
                    while chunk := response.read(1024 * 1024):
                        if is_cancelled():
                            raise DownloadCancelled()
                        output.write(chunk)
                        done += len(chunk)
                        if progress_callback and total > 0:
                            progress_callback(min(99, done * 100 // total), done, total)
                if expected > 0 and part.stat().st_size != expected:
                    raise OSError(f"Incomplete model file {name}: {part.stat().st_size} / {expected} bytes")
                part.replace(dest)
            except Exception:
                part.unlink(missing_ok=True)
                raise
        if not self.is_ready():
            raise OSError(f"Model download incomplete: {self.model_dir}")
        if progress_callback:
            progress_callback(100, total, total)
        log.info(f"Generative-fill model ready: {self.model_dir}")

    def _session(self, part: str) -> InferenceSession:
        if part not in self._sessions:
            from utils.runtime import create_session, make_session_options

            graph = self.model_dir / "int4" / part / "model.onnx"
            if not graph.is_file():
                self.download()
            self._sessions[part] = create_session(graph, prefer=self.prefer, sess_options=make_session_options())
        return self._sessions[part]

    def _load_components(self) -> tuple[Any, dict[str, Any], tuple[Any, Any]]:
        if self._tokenizer is None:
            from tokenizers import Tokenizer

            self._tokenizer = Tokenizer.from_file(str(self.model_dir / "tokenizer" / "tokenizer.json"))
            self._tokenizer.enable_truncation(max_length=512)
            self._tokenizer.enable_padding(length=512, pad_id=self._tokenizer.token_to_id("<|endoftext|>") or 0)
        if self._scheduler is None:
            self._scheduler = json.loads((self.model_dir / "scheduler" / "scheduler_config.json").read_text(encoding="utf-8"))
        if self._vae_stats is None:
            import numpy as np

            with np.load(Path(__file__).with_name(config.SIDECAR_STATS)) as stats:
                self._vae_stats = stats["running_mean"], stats["running_var"]
        return self._tokenizer, self._scheduler, self._vae_stats

    def _run_options(self, session: InferenceSession) -> Any:
        if "CUDAExecutionProvider" not in session.get_providers():
            return None
        from utils.runtime import ort

        options = ort.RunOptions()
        options.add_run_config_entry("memory.enable_memory_arena_shrinkage", "gpu:0")
        return options

    def generate(self, image_path: str, boxes: list[dict], prompt: str) -> list[dict]:
        import cv2 as cv
        import numpy as np
        from PIL import Image
        from .postprocess import empirical_mu, patchify, position_ids, sigmas, unpatchify

        if not prompt.strip():
            raise ValueError("Prompt cannot be empty")
        if not boxes or len(boxes) > 32:
            raise ValueError("Provide between 1 and 32 fill regions")
        with Image.open(image_path) as source:
            image = source.convert("RGB")
        width, height = image.size
        for box in boxes:
            if box["x"] < 0 or box["y"] < 0 or box["w"] <= 0 or box["h"] <= 0 or box["x"] + box["w"] > width or box["y"] + box["h"] > height:
                raise ValueError("Fill regions must fit inside the source image")
        if not self.is_ready():
            self.download()
        tokenizer, scheduler_config, (mean, var) = self._load_components()
        prompt_file = Path(__file__).resolve().parents[3] / "prompts" / "generative-fill-default.md"
        template = prompt_file.read_text(encoding="utf-8")
        encoded_prompt = template.replace("{{prompt}}", prompt.strip())
        prompt_text = f"<|im_start|>user\n{encoded_prompt}<|im_end|>\n<|im_start|>assistant\n<think>\n\n</think>\n\n"
        encoded = tokenizer.encode(prompt_text, add_special_tokens=False)
        input_ids = np.asarray([encoded.ids], dtype=np.int64)
        attention_mask = np.asarray([encoded.attention_mask], dtype=np.int64)
        encoder = self._session("text_encoder")
        try:
            embeds = encoder.run(
                None,
                {"input_ids": input_ids, "attention_mask": attention_mask},
                run_options=self._run_options(encoder),
            )[0]
        finally:
            self._sessions.pop("text_encoder", None)
            del encoder
        eps = json.loads((self.model_dir / "vae" / "config.json").read_text(encoding="utf-8"))["batch_norm_eps"]
        std = np.sqrt(var + eps)
        outputs = []
        log.debug(f"Generative fill: image={width}x{height}, regions={len(boxes)}")
        for index, box in enumerate(boxes):
            pad_x, pad_y = max(32, box["w"] // 4), max(32, box["h"] // 4)
            x0, y0 = max(0, box["x"] - pad_x), max(0, box["y"] - pad_y)
            x1, y1 = min(width, box["x"] + box["w"] + pad_x), min(height, box["y"] + box["h"] + pad_y)
            crop = np.asarray(image)[y0:y1, x0:x1]
            crop_h, crop_w = crop.shape[:2]
            log.debug(
                f"Generative fill region {index + 1}/{len(boxes)}: "
                f"selection={box['w']}x{box['h']}, crop={crop_w}x{crop_h}, "
                f"padding={pad_x}x{pad_y}"
            )
            scale = min(1.0, (_max_crop_pixels() / (crop_w * crop_h)) ** 0.5)
            out_w = max(32, int(round(crop_w * scale / 16) * 16))
            out_h = max(32, int(round(crop_h * scale / 16) * 16))
            resized = cv.resize(crop, (out_w, out_h), interpolation=cv.INTER_AREA if scale < 1 else cv.INTER_LINEAR)
            padded_w, padded_h = (out_w + 15) // 16 * 16, (out_h + 15) // 16 * 16
            resized = cv.copyMakeBorder(resized, 0, padded_h - out_h, 0, padded_w - out_w, cv.BORDER_REFLECT_101)
            pixels = (resized.astype(np.float32).transpose(2, 0, 1)[None] / 127.5) - 1
            log.debug(
                f"Generative fill region {index + 1}: resized={out_w}x{out_h}, "
                f"padded={padded_w}x{padded_h}, scale={scale:.3f}"
            )
            encoder = self._session("vae_encoder")
            try:
                log.debug(f"Generative fill region {index + 1}: VAE encoder started")
                vae_latents = encoder.run(
                    None,
                    {"image": pixels.astype(np.float16)},
                    run_options=self._run_options(encoder),
                )[0].astype(np.float32)
                log.debug(
                    f"Generative fill region {index + 1}: VAE encoder complete, "
                    f"latent_shape={vae_latents.shape}"
                )
            finally:
                self._sessions.pop("vae_encoder", None)
                del encoder
            ref = ((patchify(vae_latents) - mean) / std).reshape(1, 128, -1).transpose(0, 2, 1).astype(np.float16)
            latent_h, latent_w = padded_h // 16, padded_w // 16
            count = latent_h * latent_w
            log.debug(
                f"Generative fill region {index + 1}: latent_grid={latent_w}x{latent_h}, "
                f"latent_tokens={count}, reference_tokens={ref.shape[1]}, steps=4"
            )
            from utils.memory import _query_process_ram_bytes, _query_ram_detail

            def memory_sample() -> str:
                process_bytes = _query_process_ram_bytes()
                system = _query_ram_detail()
                return (
                    f"process_ram={process_bytes / 1024**3:.2f}GB" if process_bytes is not None else "process_ram=unavailable"
                ) + (
                    f", system_ram={system['used']:.2f}/{system['total']:.2f}GB ({system['percent']:.1f}%)"
                    if system else ", system_ram=unavailable"
                )
            latent = np.random.default_rng().standard_normal((1, count, 128)).astype(np.float32)
            latent_ids = position_ids(latent_h, latent_w)
            ref_ids = position_ids(vae_latents.shape[2] // 2, vae_latents.shape[3] // 2, 10)
            image_ids = np.concatenate([latent_ids, ref_ids], axis=1)
            text_ids = np.stack([np.zeros(512, np.int64), np.zeros(512, np.int64), np.zeros(512, np.int64), np.arange(512)], axis=-1)[None]
            steps = 4
            schedule = np.append(sigmas(steps, scheduler_config, count), 0.0)
            transformer = self._session("transformer")
            try:
                run_options = self._run_options(transformer)
                for step in range(steps):
                    log.debug(
                        f"Generative fill region {index + 1}: transformer step "
                        f"{step + 1}/{steps} started (tokens={count + ref.shape[1]}, {memory_sample()})"
                    )
                    current = np.concatenate([latent.astype(np.float16), ref], axis=1)
                    timestep = np.array([schedule[step]], dtype=np.float16)
                    started = time.perf_counter()
                    try:
                        noise = transformer.run(
                            None,
                            {"hidden_states": current, "encoder_hidden_states": embeds, "timestep": timestep, "img_ids": image_ids, "txt_ids": text_ids},
                            run_options=run_options,
                        )[0][:, :count].astype(np.float32)
                        latent += (schedule[step + 1] - schedule[step]) * noise
                    except Exception as error:
                        log.error(
                            f"Generative fill region {index + 1}: transformer step "
                            f"{step + 1}/{steps} failed after {time.perf_counter() - started:.1f}s "
                            f"({memory_sample()}): {error}"
                        )
                        raise
                    log.debug(
                        f"Generative fill region {index + 1}: transformer step "
                        f"{step + 1}/{steps} complete in {time.perf_counter() - started:.1f}s "
                        f"({memory_sample()})"
                    )
            finally:
                self._sessions.pop("transformer", None)
                del transformer
            packed = latent.transpose(0, 2, 1).reshape(1, 128, latent_h, latent_w)
            decoded = unpatchify(packed * std + mean)
            decoder = self._session("vae_decoder")
            try:
                log.debug(f"Generative fill region {index + 1}: VAE decoder started")
                generated = decoder.run(
                    None,
                    {"latents": decoded.astype(np.float16)},
                    run_options=self._run_options(decoder),
                )[0][0].transpose(1, 2, 0)
                log.debug(
                    f"Generative fill region {index + 1}: VAE decoder complete, "
                    f"output_shape={generated.shape}"
                )
            finally:
                self._sessions.pop("vae_decoder", None)
                del decoder
            generated = np.clip((generated.astype(np.float32) + 1) * 127.5, 0, 255).astype(np.uint8)
            generated = cv.resize(generated, (padded_w, padded_h), interpolation=cv.INTER_LANCZOS4)
            generated = cv.resize(generated[:out_h, :out_w], (crop_w, crop_h), interpolation=cv.INTER_LANCZOS4)
            dest = Path(os.environ.get("LUMINA_CACHE_DIR", Path(os.getenv("TEMP", ".")) / "lumina")) / "generative-fill" / f"{Path(image_path).stem}_{index:03d}.png"
            dest.parent.mkdir(parents=True, exist_ok=True)
            if not cv.imwrite(str(dest), cv.cvtColor(generated, cv.COLOR_RGB2BGR)):
                raise OSError(f"Could not save generated patch: {dest}")
            outputs.append({"bbox": {"x": x0, "y": y0, "w": crop_w, "h": crop_h}, "imagePath": str(dest)})
        return outputs

    def unload(self) -> None:
        self._sessions.clear()
        self._tokenizer = self._scheduler = self._vae_stats = None
