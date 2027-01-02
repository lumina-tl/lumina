from __future__ import annotations

import argparse
from contextlib import asynccontextmanager, nullcontext
import json
import os
import queue
import sys
import threading
from pathlib import Path
from typing import Any, Callable

from fastapi import Body, FastAPI, HTTPException
from fastapi.responses import StreamingResponse
import uvicorn

from schemas import (
    DetectRequest,
    DetectResponse,
    TextDetection,
    BubbleDetection,
    ModelStatus,
    ModelInfo,
    ModelDownloadRequest,
    ModelDeleteRequest,
    DeviceConfigureRequest,
    OcrRequest,
    OcrResponse,
    OcrResult,
    TranslateRequest,
    TranslateResponse,
    TranslateResult,
    InpaintPatch,
    InpaintRequest,
    InpaintResponse,
    GenerativeFillRequest,
    GenerativeFillResponse,
    SystemResourcesResponse,
    UnloadModelsRequest,
    MemoryBudgetRequest,
)

from utils.logger import log
from utils.memory import get_system_metrics, ModelTracker
from utils.download import (
    DownloadCancelled,
    cancel as _dl_cancel,
    is_cancelled as _dl_cancelled,
    reset as _dl_reset,
)

@asynccontextmanager
async def _lifespan(app: FastAPI):
    yield
    from services.inpaint_worker import worker
    worker.close()


app = FastAPI(title="Lumina Backend", version="0.1.0", lifespan=_lifespan)

# Shared download progress state (written by download thread, read by /model/progress)
_download_state: dict[str, Any] = {
    "running": False,
    "progress": 0,
    "downloaded": 0,
    "total": 0,
    "done": False,
    "error": None,
    "cancelled": False,
}


def _cleanup_stale_parts() -> None:
    """Remove leftover ``*.part`` files from interrupted/cancelled downloads."""
    try:
        from services.detect.base import _models_dir

        removed = 0
        for p in _models_dir().rglob("*.part"):
            try:
                p.unlink(missing_ok=True)
                removed += 1
            except OSError:
                pass
        if removed:
            log.info(f"Removed {removed} stale .part download file(s)")
    except Exception as e:
        log.debug(f"Stale .part cleanup skipped: {e}")


_cleanup_stale_parts()


def _auto_download_anglenet() -> None:
    """Background auto-download of the global AngleNet model at startup.

    AngleNet is tiny (~2 MB) and needed for textAngle on every page, so it
    is fetched automatically instead of waiting for a manual Settings
    download. Skips silently when already present; a failure only logs.
    """
    try:
        from services import anglenet

        if anglenet.is_ready():
            return
        log.info("AngleNet missing - starting background auto-download")
        anglenet.download()
        log.info("AngleNet auto-download finished")
    except Exception as e:
        log.error(f"AngleNet auto-download failed: {e}")


threading.Thread(target=_auto_download_anglenet, daemon=True).start()


def _warmup_llm_sdks() -> None:
    """Pre-import the LLM SDKs so the first /translate doesn't pay the import
    cost inside the request. Runs non-blocking after startup; the window can
    open immediately and by the time a user translates, the SDKs are loaded.
    Importing is thread-safe (Python module lock) and idempotent.
    """
    try:
        import openai  # noqa: F401

        log.debug("LLM SDK warmup complete")
    except Exception as e:
        log.debug(f"LLM SDK warmup skipped: {e}")


threading.Thread(target=_warmup_llm_sdks, daemon=True).start()


@app.get("/health")
def health():
    return {"status": "ok"}


@app.get("/device")
def device_info():
    """Active execution provider + GPU list for the Settings → Models badge."""
    from utils.runtime import get_device_info

    return get_device_info()


@app.post("/device/configure")
def device_configure(req: DeviceConfigureRequest):
    """Toggle GPU acceleration for this backend process (no restart needed)."""
    from utils.runtime import configure

    with _inpaint_worker.lock:
        _unload_inpaint()
        return configure(req.useGpu)


from utils.memory import ModelTracker

_tracker = ModelTracker()

from services.inpaint_worker import worker as _inpaint_worker


def _unload_inpaint(model_id: str | None = None) -> None:
    _inpaint_worker.call("unload", model_id, start=False)


def _crop_boxes(boxes, bounds):
    left, top, right, bottom = bounds
    local, indices = [], []
    for i, item in enumerate(boxes):
        box = item.model_dump()
        x, y = max(left, box["x"]), max(top, box["y"])
        x2, y2 = min(right, box["x"] + box["w"]), min(bottom, box["y"] + box["h"])
        if x2 > x and y2 > y:
            local.append({**box, "x": x - left, "y": y - top, "w": x2 - x, "h": y2 - y})
            indices.append(i)
    return local, indices


def _run_ocr(req: OcrRequest, on_progress=None):
    from services.ocr import ocr_boxes
    if req.crop is None:
        texts = ocr_boxes(req.imagePath, [b.model_dump() for b in req.boxes], model=req.model, **({"on_progress": on_progress} if on_progress else {}))
        return [OcrResult(index=i, text=t) for i, t in enumerate(texts)]
    from services.detect import cropped_image
    with cropped_image(req.imagePath, req.crop.model_dump()) as (path, bounds, _):
        boxes, indices = _crop_boxes(req.boxes, bounds)
        if not boxes:
            return []
        texts = ocr_boxes(path, boxes, model=req.model, **({"on_progress": on_progress} if on_progress else {}))
        return [OcrResult(index=i, text=t) for i, t in zip(indices, texts)]


def _run_inpaint(req: InpaintRequest, on_progress=None):
    def run(path, boxes, mask_path):
        return _inpaint_worker.call("inpaint", {
            "image_path": path, "boxes": boxes, "model": req.model,
            "mask_path": mask_path, "variant": req.variant,
            "force_ai": req.forceAi, "ep": os.environ.get("LUMINA_EP"),
        }, progress=on_progress)
    if req.crop is None:
        return run(req.imagePath, [b.model_dump() for b in req.boxes], req.maskPath)
    from services.detect import cropped_image
    from PIL import Image
    with cropped_image(req.imagePath, req.crop.model_dump()) as (path, bounds, size):
        boxes, _ = _crop_boxes(req.boxes, bounds)
        if not boxes:
            return []
        mask_path = None
        if req.maskPath:
            with Image.open(req.maskPath) as mask:
                if mask.size != size:
                    raise ValueError("Inpaint mask size does not match image")
                mask_path = str(Path(path).with_name("mask.png"))
                mask.crop(bounds).save(mask_path)
        patches = run(path, boxes, mask_path)
        for patch in patches:
            for key in ("bbox", "sourceBox"):
                if patch.get(key):
                    patch[key] = {**patch[key], "x": patch[key]["x"] + bounds[0], "y": patch[key]["y"] + bounds[1]}
        return patches


@app.post("/system/memory-budget")
def set_system_memory_budget(req: MemoryBudgetRequest):
    """Set the approximate RAM target used for idle-model eviction."""
    _tracker.set_ram_budget_gb(req.ramGb)
    return {"ramGb": _tracker.ram_budget_gb}


def _register_models() -> None:
    """Register model kinds with their unload functions (lazy, one-time)."""
    from services.detect import unload_models as unload_detect
    from services.ocr import unload_models as unload_ocr
    from services.generative_fill import unload_models as unload_generative_fill

    _tracker.register("detect", unload_detect)
    _tracker.register("ocr", unload_ocr)
    _tracker.register("inpaint", _unload_inpaint)
    _tracker.register("generative_fill", unload_generative_fill)

def _keep_one_hot(kind: str) -> None:
    """Touch model kind and evict idle ones if memory is under pressure.

    Replaces the old always-unload approach with a memory-aware LRU.
    Set ``LUMINA_KEEP_MODELS=1`` to disable (keep everything loaded).
    """
    _ensure_registered()
    _tracker.touch(kind)
    _tracker.evict_if_needed()

# Auto-register on first use
def _ensure_registered() -> None:
    if not _tracker._unload_fn:
        try:
            _register_models()
        except Exception as e:
            log.debug(f"Model tracker registration skipped: {e}")


@app.post("/detect", response_model=DetectResponse)
def detect(req: DetectRequest):
    if not Path(req.imagePath).is_file():
        raise HTTPException(status_code=400, detail="Image file not found")

    try:
        from services.detect import detect as run_detect

        log.debug(f"Detect: model={req.model}, path={req.imagePath}")
        if req.crop is None:
            result = run_detect(req.imagePath, model=req.model)
        else:
            result = run_detect(req.imagePath, model=req.model, crop=req.crop.model_dump())
        texts = result["textDetections"]
        if texts:
            from services.color import detect_text_styles

            log.debug(f"Detect: {len(texts)} text box(es), running color analysis")
            styles = detect_text_styles(req.imagePath, [t["bbox"] for t in texts])
            for det, style in zip(texts, styles):
                if style["color"]:
                    det["textColor"] = style["color"]
                if style["angle"] is not None:
                    det["textAngle"] = style["angle"]
        return DetectResponse(
            textDetections=[TextDetection(**d) for d in texts],
            bubbleDetections=[
                BubbleDetection(**d)
                for d in result.get("bubbleDetections", [])
            ],
            maskPath=result.get("maskPath"),
        )
    except Exception as e:
        log.error(f"Detect failed: {e}")
        import traceback

        log.debug(traceback.format_exc())
        raise HTTPException(status_code=500, detail=str(e))
    finally:
        _keep_one_hot("detect")


@app.post("/ocr", response_model=OcrResponse)
def ocr(req: OcrRequest):
    if not Path(req.imagePath).is_file():
        raise HTTPException(status_code=400, detail="Image file not found")
    if not req.boxes:
        return OcrResponse(results=[])

    try:
        log.debug(f"OCR: model={req.model}, {len(req.boxes)} box(es)")
        return OcrResponse(results=_run_ocr(req))
    except Exception as e:
        log.error(f"OCR failed: {e}")
        import traceback

        log.debug(traceback.format_exc())
        raise HTTPException(status_code=500, detail=str(e))
    finally:
        _keep_one_hot("ocr")


@app.post("/ocr/stream")
def ocr_stream(req: OcrRequest):
    if not Path(req.imagePath).is_file():
        raise HTTPException(status_code=400, detail="Image file not found")
    if not req.boxes:
        def empty_gen():
            yield json.dumps({"type": "done", "results": []}) + "\n"

        return StreamingResponse(empty_gen(), media_type="application/x-ndjson")

    def generate():
        q: queue.Queue = queue.Queue()

        def worker():
            try:
                log.debug(f"OCR stream: model={req.model}, {len(req.boxes)} box(es)")

                def on_progress(cur: int, total: int):
                    q.put({"type": "progress", "current": cur, "total": total})

                results = [r.model_dump() for r in _run_ocr(req, on_progress)]
                q.put({"type": "done", "results": results})
            except Exception as e:
                log.error(f"OCR stream failed: {e}")
                import traceback

                log.debug(traceback.format_exc())
                q.put({"type": "error", "detail": str(e)})
            finally:
                _keep_one_hot("ocr")
                q.put(None)

        threading.Thread(target=worker, daemon=True).start()
        while True:
            msg = q.get()
            if msg is None:
                break
            yield json.dumps(msg) + "\n"

    return StreamingResponse(generate(), media_type="application/x-ndjson")


@app.post("/translate", response_model=TranslateResponse)
def translate(req: TranslateRequest):
    if not req.texts:
        return TranslateResponse(results=[])

    try:
        from services.translate import translate_texts, TranslateError

        cfg = req.config.model_dump()
        log.debug(f"Translate: {len(req.texts)} text(s), provider={cfg.get('provider', '?')}")
        prev_lines = req.previousLines or []
        # Per-text continuity context (used by single-text LLM calls)
        if prev_lines:
            cfg["previousLines"] = prev_lines
        if req.types:
            cfg["types"] = req.types
        if req.pageContext:
            cfg["pageContext"] = req.pageContext
        try:
            translated = translate_texts(req.texts, cfg)
        except TranslateError as e:
            raise HTTPException(status_code=400, detail=str(e))
        except Exception as e:
            raise HTTPException(status_code=502, detail=f"Translation failed: {e}")
        return TranslateResponse(
            results=[TranslateResult(index=i, text=t) for i, t in enumerate(translated)]
        )
    except HTTPException:
        raise
    except Exception as e:
        log.error(f"Translate failed: {e}")
        import traceback

        log.debug(traceback.format_exc())
        raise HTTPException(status_code=500, detail=str(e))


@app.post("/generative-fill/prompt")
def generative_fill_prompt(req: dict):
    idea = str(req.get("idea", "")).strip()
    if not idea:
        raise HTTPException(status_code=400, detail="Prompt idea cannot be empty")
    config = req.get("config") or {}
    provider = config.get("provider", "unknown")
    log.debug(f"Generative fill prompt request: provider={provider}, idea_chars={len(idea)}")
    try:
        from services.translate import translate_text, TranslateError
        config = {**config, "llmInstruction": ""}
        prompt_file = Path(__file__).resolve().parent / "prompts" / "generative-fill-prompt-generator.md"
        instruction = prompt_file.read_text(encoding="utf-8").replace("{{prompt}}", idea)
        config["llmInstruction"] = instruction
        generated = translate_text(idea, {**config, "targetLang": "English"}).strip()
        if not generated:
            raise TranslateError("Prompt generator returned empty text")
        log.debug(f"Generative fill prompt generated: provider={provider}, result_chars={len(generated)}")
        return {"prompt": generated}
    except HTTPException:
        raise
    except Exception as e:
        log.error(f"Generative fill prompt failed: provider={provider}, error={e}")
        raise HTTPException(status_code=502, detail=f"Prompt generation failed: {e}")

@app.post("/inpaint", response_model=InpaintResponse)
def inpaint(req: InpaintRequest):
    if not Path(req.imagePath).is_file():
        raise HTTPException(status_code=400, detail="Image file not found")

    try:
        log.debug(f"Inpaint: model={req.model}, {len(req.boxes)} box(es)")
        patches = _run_inpaint(req)
        return InpaintResponse(
            patches=[InpaintPatch.model_validate(p) for p in patches]
        )
    except Exception as e:
        log.error(f"Inpaint failed: {e}")
        import traceback

        log.debug(traceback.format_exc())
        raise HTTPException(status_code=500, detail=str(e))
    finally:
        _keep_one_hot("inpaint")


@app.post("/inpaint/stream")
def inpaint_stream(req: InpaintRequest):
    if not Path(req.imagePath).is_file():
        raise HTTPException(status_code=400, detail="Image file not found")
    if not req.boxes:
        def empty_gen():
            yield json.dumps({"type": "done", "patches": []}) + "\n"

        return StreamingResponse(empty_gen(), media_type="application/x-ndjson")

    def generate():
        q: queue.Queue = queue.Queue()

        def worker():
            try:
                log.debug(f"Inpaint stream: model={req.model}, {len(req.boxes)} box(es)")

                def on_progress(cur: int, total: int):
                    q.put({"type": "progress", "current": cur, "total": total})

                patches = _run_inpaint(req, on_progress)
                results = [
                    InpaintPatch.model_validate(p).model_dump()
                    for p in patches
                ]
                q.put({"type": "done", "patches": results})
            except Exception as e:
                log.error(f"Inpaint stream failed: {e}")
                import traceback

                log.debug(traceback.format_exc())
                q.put({"type": "error", "detail": str(e)})
            finally:
                _keep_one_hot("inpaint")
                q.put(None)

        threading.Thread(target=worker, daemon=True).start()
        while True:
            msg = q.get()
            if msg is None:
                break
            yield json.dumps(msg) + "\n"

    return StreamingResponse(generate(), media_type="application/x-ndjson")


@app.post("/generative-fill", response_model=GenerativeFillResponse)
def generative_fill(req: GenerativeFillRequest):
    from services import generative_fill as service

    cloud = req.cloud
    if cloud is not None:
        if cloud.get("mode") != "cloud" or cloud.get("provider") != "cloudflare":
            raise HTTPException(status_code=400, detail="Unsupported cloud generative-fill provider")
        model = service.CLOUD_MODELS.get(req.model)
    else:
        model = service.MODELS.get(req.model)
    if model is None:
        raise HTTPException(status_code=400, detail=f"Unknown generative-fill model: {req.model}")
    try:
        for box in req.boxes:
            if box.w < 1 or box.h < 1:
                raise ValueError("Fill regions must have positive dimensions")
        options = {"cloud": cloud} if cloud is not None else {}
        if req.crop is None:
            results = model.generate(req.imagePath, [box.model_dump() for box in req.boxes], req.prompt, **options)
        else:
            from services.detect import cropped_image
            with cropped_image(req.imagePath, req.crop.model_dump()) as (path, bounds, _):
                boxes, _ = _crop_boxes(req.boxes, bounds)
                results = model.generate(path, boxes, req.prompt, **options) if boxes else []
                for result in results:
                    box = result["bbox"]
                    result["bbox"] = {**box, "x": box["x"] + bounds[0], "y": box["y"] + bounds[1]}
        _keep_one_hot("generative_fill")
        return GenerativeFillResponse.model_validate({"results": results})
    except (FileNotFoundError, ValueError) as e:
        raise HTTPException(status_code=400, detail=str(e)) from e
    except Exception as e:
        log.error(f"Generative fill failed: {e}")
        raise HTTPException(status_code=500, detail=f"Generative fill failed: {e}") from e

def _all_model_infos() -> list[dict]:
    from services.detect import get_models_info as detect_infos
    from services.ocr import get_models_info as ocr_infos
    from services.inpaint import get_models_info as inpaint_infos
    from services.generative_fill import get_models_info as generative_fill_infos
    from services import anglenet
    from services.detect import MODELS as detect_models
    from services.ocr import MODELS as ocr_models
    from services.inpaint import MODELS as inpaint_models
    from services.generative_fill.flux_2_klein_4b.config import DOWNLOAD_FILES as flux_files
    from utils.download import estimated_download_size

    aux = {
        "id": "anglenet",
        "name": "AngleNet",
        "kind": "aux",
        "status": "ready",
        "ready": anglenet.is_ready(),
        "size": anglenet.size(),
        "prefer": "cpu",
    }
    infos = detect_infos() + ocr_infos() + inpaint_infos() + generative_fill_infos() + [aux]
    sources = {
        **{(kind, key): [(model.model_id, model.model_filename)]
           for kind, registry in (("detect", detect_models), ("inpaint", inpaint_models))
           for key, model in registry.items()},
        **{("ocr", key): [(model.model_id, name) for name in model.download_files]
           for key, model in ocr_models.items()},
        ("generative_fill", "flux_2_klein_4b"): flux_files,
        ("aux", "anglenet"): [(anglenet.REPO_ID, anglenet._ANGLE_FILE)],
    }
    for info in infos:
        info["download_size"] = estimated_download_size(sources.get((info["kind"], info["id"]), []))
    return infos


@app.get("/models", response_model=ModelStatus)
def models_list():
    """Full model registry: per-model ready state + sizes for the settings UI."""
    infos = _all_model_infos()
    return ModelStatus(
        cached=all(i["ready"] for i in infos),
        models=[ModelInfo.model_validate(i) for i in infos],
    )


@app.get("/model/check", response_model=ModelStatus)
def model_check():
    return models_list()


@app.post("/model/download")
def model_download(req: ModelDownloadRequest):
    """Start background downloads for the requested models only.
    Empty `models` = every missing model. Poll /model/progress for status."""
    from services import detect as detect_service
    from services import ocr as ocr_service
    from services import inpaint as inpaint_service
    from services import generative_fill as generative_fill_service

    if _download_state["running"]:
        return {"status": "started"}

    def _cb(pct: int, downloaded: int, total: int) -> None:
        _download_state["progress"] = pct
        _download_state["downloaded"] = downloaded
        _download_state["total"] = total

    # Resolve requested ids → [(progress label, downloader), ...], skipping
    # models that are already installed. `None` = download everything.
    want = set(req.models) if req.models else None

    def _wants(x: str) -> bool:
        return want is None or x in want

    targets: list[tuple[str, Callable[[], None]]] = []

    if _wants("detect"):
        detect_ids = list(detect_service.MODELS)
    else:
        detect_ids = [x for x in (want or []) if x in detect_service.MODELS]
    for name in detect_ids:
        model = detect_service.MODELS[name]
        if not model.is_ready():
            targets.append(("detect", lambda m=model: m.download(_cb)))

    if _wants("ocr"):
        ocr_ids = list(ocr_service.MODELS)
    else:
        ocr_ids = [x for x in (want or []) if x in ocr_service.MODELS]
    for name in ocr_ids:
        model = ocr_service.MODELS[name]
        if not model.is_ready():
            targets.append(("ocr", lambda m=model: m.download(_cb)))

    if _wants("inpaint"):
        inpaint_ids = list(inpaint_service.MODELS)
    else:
        inpaint_ids = [x for x in (want or []) if x in inpaint_service.MODELS]
    for name in inpaint_ids:
        model = inpaint_service.MODELS[name]
        if not model.is_ready():
            targets.append(("inpaint", lambda m=model: m.download(_cb)))

    generative_ids = (
        list(generative_fill_service.MODELS)
        if _wants("generative_fill")
        else [x for x in (want or []) if x in generative_fill_service.MODELS]
    )
    for name in generative_ids:
        model = generative_fill_service.MODELS[name]
        if not model.is_ready():
            targets.append(("generative_fill", lambda m=model: m.download(_cb)))

    from services import anglenet

    if _wants("aux") and not anglenet.is_ready():
        targets.append(("aux", lambda: anglenet.download(_cb)))

    if not targets:
        return {"status": "ok", "alreadyPresent": True}

    _dl_reset()
    _download_state.update(
        {"running": True, "progress": 0, "downloaded": 0, "total": 0, "done": False, "error": None, "model": None, "cancelled": False}
    )

    def _worker() -> None:
        try:
            for label, fn in targets:
                if _dl_cancelled():
                    break
                _download_state["model"] = label
                fn()
            if _dl_cancelled():
                _download_state["cancelled"] = True
            else:
                _download_state["done"] = True
                _download_state["progress"] = 100
        except DownloadCancelled:
            _download_state["cancelled"] = True
        except Exception as e:
            log.error(f"Model download failed: {e}")
            import traceback

            log.debug(traceback.format_exc())
            _download_state["error"] = str(e)
        finally:
            _download_state["running"] = False
            _dl_reset()

    threading.Thread(target=_worker, daemon=True).start()
    return {"status": "started"}


@app.get("/model/progress")
def model_progress():
    """Poll download progress: {running, progress, downloaded, total, done, error}."""
    return dict(_download_state)


@app.post("/model/cancel")
def model_cancel():
    """Cancel the in-flight model download; temp .part files are removed."""
    _dl_cancel()
    return {"status": "ok"}


@app.post("/model/delete")
def model_delete(req: ModelDeleteRequest):
    """Unload and remove one registered model from the configured models directory."""
    if _download_state["running"]:
        raise HTTPException(status_code=409, detail="A model download is active")

    import shutil
    from services.detect.base import _models_dir
    from services import anglenet
    from services import detect as detect_service
    from services import inpaint as inpaint_service
    from services import ocr as ocr_service
    from services import generative_fill as generative_fill_service

    target: Path | None = None
    unload: Callable[[], None] | None = None

    if req.modelId in ocr_service.MODELS:
        ocr_m = ocr_service.MODELS[req.modelId]
        target = ocr_m.model_dir
        unload = ocr_m.unload
    elif req.modelId in detect_service.MODELS:
        det_m = detect_service.MODELS[req.modelId]
        target = det_m.model_path
        unload = det_m.unload
    elif req.modelId in inpaint_service.MODELS:
        inp_m = inpaint_service.MODELS[req.modelId]
        target = inp_m.model_path
        unload = lambda: _unload_inpaint(req.modelId)
    elif req.modelId in generative_fill_service.MODELS:
        gen_m = generative_fill_service.MODELS[req.modelId]
        target = gen_m.model_dir
        unload = gen_m.unload
    elif req.modelId == "anglenet":
        target = anglenet.model_dir(_models_dir())
        unload = anglenet.unload

    if target is None or unload is None:
        raise HTTPException(status_code=404, detail="Unknown model")

    models_root = _models_dir().resolve()
    resolved_target = target.resolve()
    try:
        resolved_target.relative_to(models_root)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail="Invalid model path") from exc

    with _inpaint_worker.lock if req.modelId in inpaint_service.MODELS else nullcontext():
        unload()
        if target.is_symlink():
            target.unlink()
        elif resolved_target.is_dir():
            shutil.rmtree(resolved_target)
        else:
            resolved_target.unlink(missing_ok=True)
            # Also clean up potential ONNX Runtime optimized graph caches (*.opt)
            for opt in models_root.glob(f"{target.name}.*.opt"):
                try:
                    opt.unlink(missing_ok=True)
                except OSError:
                    pass

    log.info(f"Removed downloaded model: {req.modelId}")
    return {"status": "deleted", "modelId": req.modelId}


def _is_model_loaded(m: Any) -> bool:
    for attr in ("_session", "_sessions", "_enc", "_vis"):
        value = vars(m).get(attr)
        if value is not None and (not isinstance(value, (dict, list, set, tuple)) or value):
            return True
    return False


def _get_loaded_models() -> list[dict[str, str]]:
    loaded: list[dict[str, str]] = []
    try:
        from services import detect as detect_service
        for model_id, m in detect_service.MODELS.items():
            if _is_model_loaded(m):
                loaded.append({"id": model_id, "name": m.name or model_id})
    except Exception:
        pass
    try:
        from services import ocr as ocr_service
        for model_id, m in ocr_service.MODELS.items():
            if _is_model_loaded(m):
                loaded.append({"id": model_id, "name": m.name or model_id})
    except Exception:
        pass
    try:
        from services import inpaint as inpaint_service
        for model_id in _inpaint_worker.call("loaded", start=False):
            m = inpaint_service.MODELS[model_id]
            loaded.append({"id": model_id, "name": m.name or model_id})
    except Exception:
        pass
    try:
        from services import generative_fill as generative_fill_service
        for model_id, m in generative_fill_service.MODELS.items():
            if _is_model_loaded(m):
                loaded.append({"id": model_id, "name": m.name or model_id})
    except Exception:
        pass
    try:
        from services import anglenet
        if getattr(anglenet, "_session", None) is not None:
            loaded.append({"id": "anglenet", "name": "AngleNet"})
    except Exception:
        pass
    return loaded


@app.get("/system/resources", response_model=SystemResourcesResponse)
@app.post("/system/resources", response_model=SystemResourcesResponse)
def system_resources():
    """Snapshot of system CPU, RAM, VRAM, and currently loaded models."""
    metrics = get_system_metrics()
    items = _get_loaded_models()
    metrics["models"] = {
        "count": len(items),
        "loaded": [item["name"] for item in items],
        "items": items,
    }
    return SystemResourcesResponse.model_validate(metrics)


@app.post("/system/unload-models")
def system_unload_models(req: UnloadModelsRequest = Body(default_factory=UnloadModelsRequest)):
    """Unload one or all model sessions from VRAM and RAM."""
    import gc

    if req.modelId:
        from services import anglenet
        from services import detect as detect_service
        from services import inpaint as inpaint_service
        from services import ocr as ocr_service
        from services import generative_fill as generative_fill_service

        model_id = req.modelId
        kind: str | None = None
        unload: Callable[[], None] | None = None
        models_map: dict[str, Any] | None = None

        if model_id in detect_service.MODELS:
            kind = "detect"
            models_map = detect_service.MODELS
            unload = models_map[model_id].unload
        elif model_id in ocr_service.MODELS:
            kind = "ocr"
            models_map = ocr_service.MODELS
            unload = models_map[model_id].unload
        elif model_id in inpaint_service.MODELS:
            kind = "inpaint"
            models_map = inpaint_service.MODELS
            unload = lambda: _unload_inpaint(model_id)
        elif model_id in generative_fill_service.MODELS:
            kind = "generative_fill"
            models_map = generative_fill_service.MODELS
            unload = models_map[model_id].unload
        elif model_id == "anglenet":
            unload = anglenet.unload

        if unload is None:
            raise HTTPException(status_code=404, detail="Unknown model")

        unload()
        if kind and models_map and not (bool(_inpaint_worker.call("loaded", start=False)) if kind == "inpaint" else any(_is_model_loaded(m) for m in models_map.values())):
            _tracker.remove(kind)
        gc.collect()
        return {"unloaded": 1, "modelId": model_id, "status": "ok"}

    count = 0
    try:
        from services import detect as detect_service
        detect_service.unload_models()
        count += 1
    except Exception:
        pass
    try:
        from services import ocr as ocr_service
        ocr_service.unload_models()
        count += 1
    except Exception:
        pass
    try:
        _unload_inpaint()
        count += 1
    except Exception:
        pass
    try:
        from services import generative_fill as generative_fill_service
        generative_fill_service.unload_models()
        count += 1
    except Exception:
        pass
    try:
        from services import anglenet
        anglenet.unload()
    except Exception:
        pass
    _tracker.clear()
    gc.collect()
    return {"unloaded": count, "status": "ok"}


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--port", type=int, default=8765)
    args = parser.parse_args()
    log.info(f"Starting backend on port {args.port}")
    uvicorn.run(
        app,
        host="127.0.0.1",
        port=args.port,
        log_level="info",
        access_log=False,
    )


if __name__ == "__main__":
    main()
