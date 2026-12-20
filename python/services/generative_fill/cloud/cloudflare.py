"""Cloudflare Workers AI adapter for FLUX.2 Klein 4B."""
from __future__ import annotations

import base64
import io
import json
import os
import time
import urllib.error
import urllib.request
from pathlib import Path
from typing import Any

from PIL import Image

from services.generative_fill.prompt import build_prompt
from utils.logger import log

MODEL_ID = "@cf/black-forest-labs/flux-2-klein-4b"


class CloudflareFlux2Klein4B:
    name = "FLUX.2 Klein 4B (Cloudflare)"
    prefer = "cloudflare"

    @staticmethod
    def is_ready() -> bool:
        return True

    @staticmethod
    def size() -> int:
        return 0

    @staticmethod
    def unload() -> None:
        return None

    @staticmethod
    def _request(image: Image.Image, prompt: str, account_id: str, api_token: str) -> Image.Image:
        if not account_id.strip() or not api_token.strip():
            raise ValueError("Configure your Cloudflare Account ID and API token in Generative Fill settings.")
        image_buffer = io.BytesIO()
        image.save(image_buffer, format="PNG")
        image_buffer.seek(0)
        if any(char in account_id for char in "/?#"):
            raise ValueError("Cloudflare Account ID is invalid")
        boundary = f"----LuminaBoundary{time.time_ns()}"
        body = bytearray()

        def add_field(name: str, value: str, filename: str | None = None, content_type: str | None = None) -> None:
            body.extend(f"--{boundary}\r\n".encode())
            disposition = f'Content-Disposition: form-data; name="{name}"'
            if filename:
                disposition += f'; filename="{filename}"'
            body.extend(f"{disposition}\r\n".encode())
            if content_type:
                body.extend(f"Content-Type: {content_type}\r\n".encode())
            body.extend(b"\r\n")
            body.extend(value.encode() if filename is None else image_buffer.getvalue())
            body.extend(b"\r\n")

        add_field("prompt", prompt)
        add_field("width", str(image.width))
        add_field("height", str(image.height))
        add_field("input_image_0", "", "image.png", "image/png")
        body.extend(f"--{boundary}--\r\n".encode())
        url = f"https://api.cloudflare.com/client/v4/accounts/{account_id.strip()}/ai/run/{MODEL_ID}"
        log.debug(
            f"Cloudflare Workers AI request: model={MODEL_ID}, image={image.width}x{image.height}, bytes={len(image_buffer.getvalue())}"
        )
        started = time.perf_counter()
        request = urllib.request.Request(
            url,
            data=bytes(body),
            headers={
                "Authorization": f"Bearer {api_token}",
                "Content-Type": f"multipart/form-data; boundary={boundary}",
            },
        )
        try:
            with urllib.request.urlopen(request, timeout=180) as response:
                response_bytes = response.read()
                content_type = response.headers.get("content-type", "")
                status = response.status
        except urllib.error.HTTPError as error:
            response_body = error.read(4096).decode("utf-8", errors="replace").strip()
            try:
                error_payload = json.loads(response_body)
                details = error_payload.get("errors") or error_payload.get("messages") or error_payload
                detail_text = json.dumps(details, ensure_ascii=False)[:1000]
            except (json.JSONDecodeError, TypeError):
                detail_text = response_body[:1000] or error.reason
            log.error(
                f"Cloudflare Workers AI request failed: HTTP {error.code} after {time.perf_counter() - started:.1f}s: {detail_text}"
            )
            raise RuntimeError(f"Cloudflare Workers AI request failed (HTTP {error.code}): {detail_text}") from error
        except Exception as error:
            log.error(
                f"Cloudflare Workers AI request failed after {time.perf_counter() - started:.1f}s: {type(error).__name__}: {error}"
            )
            raise
        log.info(
            f"Cloudflare Workers AI response: HTTP {status}, content_type={content_type}, bytes={len(response_bytes)}, elapsed={time.perf_counter() - started:.1f}s"
        )
        if content_type.startswith("image/"):
            generated = Image.open(io.BytesIO(response_bytes)).convert("RGB")
            log.debug(f"Cloudflare Workers AI image decoded: {generated.width}x{generated.height}")
            if generated.size != image.size:
                log.warn(
                    f"Cloudflare Workers AI response size differs from sent size: "
                    f"sent={image.width}x{image.height}, received={generated.width}x{generated.height}"
                )
            return generated
        try:
            result: Any = json.loads(response_bytes)
            encoded = result.get("result", {}).get("image")
            if not isinstance(encoded, str):
                raise ValueError("Missing generated image")
            generated = Image.open(io.BytesIO(base64.b64decode(encoded))).convert("RGB")
            log.debug(f"Cloudflare Workers AI image decoded: {generated.width}x{generated.height}")
            if generated.size != image.size:
                log.warn(
                    f"Cloudflare Workers AI response size differs from sent size: "
                    f"sent={image.width}x{image.height}, received={generated.width}x{generated.height}"
                )
            return generated
        except Exception as error:
            log.error(f"Cloudflare Workers AI returned an invalid image response: {type(error).__name__}: {error}")
            raise RuntimeError("Cloudflare Workers AI returned an invalid image response.") from error

    def generate(
        self,
        image_path: str,
        boxes: list[dict[str, int]],
        prompt: str,
        cloud: dict[str, str] | None = None,
    ) -> list[dict[str, Any]]:
        if not prompt.strip():
            raise ValueError("Prompt cannot be empty")
        if not boxes or len(boxes) > 32:
            raise ValueError("Provide between 1 and 32 fill regions")
        account_id = (cloud or {}).get("accountId") or ""
        api_token = (cloud or {}).get("apiToken") or ""
        if not isinstance(account_id, str) or not isinstance(api_token, str):
            raise ValueError("Cloudflare Account ID and API token must be text values")
        if not account_id.strip() or not api_token.strip():
            raise ValueError("Configure your Cloudflare Account ID and API token in Generative Fill settings.")
        if any(char not in "0123456789abcdefABCDEF" for char in account_id.strip()):
            raise ValueError("Cloudflare Account ID must be a hexadecimal ID")
        with Image.open(image_path) as source:
            image = source.convert("RGB")
        width, height = image.size
        log.info(
            f"Generative fill via Cloudflare: image={width}x{height}, regions={len(boxes)}, model={MODEL_ID}"
        )
        outputs = []
        cache_dir = Path(os.environ.get("LUMINA_CACHE_DIR", Path(os.getenv("TEMP", ".")) / "lumina")) / "generative-fill"
        for index, box in enumerate(boxes):
            x, y, w, h = box["x"], box["y"], box["w"], box["h"]
            if x < 0 or y < 0 or w <= 0 or h <= 0 or x + w > width or y + h > height:
                raise ValueError("Fill regions must fit inside the source image")
            margin = max(32, round(max(w, h) * 0.25))
            crop_x0 = max(0, x - margin)
            crop_y0 = max(0, y - margin)
            crop_x1 = min(width, x + w + margin)
            crop_y1 = min(height, y + h + margin)
            crop = image.crop((crop_x0, crop_y0, crop_x1, crop_y1))
            input_size = crop.size
            crop.thumbnail((512, 512), Image.Resampling.LANCZOS)
            scale = 1.0
            out_w = max(32, int(round(crop.width * scale / 16) * 16))
            out_h = max(32, int(round(crop.height * scale / 16) * 16))
            crop = crop.resize((out_w, out_h), Image.Resampling.LANCZOS)
            log.debug(
                f"Cloudflare generative-fill region {index + 1}/{len(boxes)}: bbox=({x},{y},{w},{h}), context={input_size[0]}x{input_size[1]}, input={crop.width}x{crop.height}"
            )
            generated = self._request(crop, build_prompt(prompt), account_id, api_token)
            generated = generated.resize(input_size, Image.Resampling.LANCZOS)
            patch_x0 = round((x - crop_x0))
            patch_y0 = round((y - crop_y0))
            generated = generated.crop((patch_x0, patch_y0, patch_x0 + w, patch_y0 + h))
            dest = cache_dir / f"cloudflare_{Path(image_path).stem}_{time.time_ns()}_{index:03d}.png"
            dest.parent.mkdir(parents=True, exist_ok=True)
            generated.save(dest, format="PNG")
            log.info(
                f"Cloudflare generative-fill region {index + 1}/{len(boxes)} saved: {dest.name}, size={w}x{h}"
            )
            outputs.append({"bbox": {"x": x, "y": y, "w": w, "h": h}, "imagePath": str(dest)})
        log.info(f"Cloudflare generative fill complete: {len(outputs)} region(s)")
        return outputs
