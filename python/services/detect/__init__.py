"""Detection model registry — add new model packages + one MODELS entry."""
from __future__ import annotations

from typing import Optional
from contextlib import contextmanager
from math import ceil, floor
import tempfile
from pathlib import Path
from uuid import uuid4

import numpy as np
from PIL import Image

from .rfdetr_seg.mask import save_mask

from .base import BaseDetectModel, ProgressCallback
from .rtdetr.model import RTDetrModel
from .rfdetr_seg.model import RfDetrSegModel
from utils.logger import log

MODELS: dict[str, BaseDetectModel] = {
    "rtdetr": RTDetrModel(),
    "rfdetr_seg": RfDetrSegModel(),
}
DEFAULT_MODEL = "rtdetr"

# Legacy: main.py can set this before download_model(); per-call callback wins.
progress_callback: ProgressCallback = None


def get_models() -> dict[str, BaseDetectModel]:
    return dict(MODELS)


def get_models_info() -> list[dict]:
    """Registry metadata for the settings → Models manager."""
    return [
        {
            "id": name,
            "name": m.name,
            "kind": "detect",
            "ready": m.is_ready(),
            "size": m.size(),
            "prefer": getattr(m, "prefer", None),
        }
        for name, m in MODELS.items()
    ]


def is_model_ready(model: Optional[str] = None) -> bool:
    names = [model] if model else list(MODELS)
    return all(MODELS[n].is_ready() for n in names)


def download_model(callback: ProgressCallback = None) -> None:
    cb = callback or progress_callback
    for name, m in MODELS.items():
        if not m.is_ready():
            log.info(f"Downloading detect model: {name}")
            m.download(cb)


@contextmanager
def cropped_image(image_path: str, crop: dict):
    """Yield temporary cropped PNG path, integer bounds and original size."""
    with Image.open(image_path) as source:
        width, height = source.size
        x, y, w, h = (crop[k] for k in ("x", "y", "w", "h"))
        if w <= 0 or h <= 0:
            raise ValueError("Invalid page crop")
        left, top = max(0, floor(x)), max(0, floor(y))
        right, bottom = min(width, ceil(x + w)), min(height, ceil(y + h))
        if right <= left or bottom <= top:
            raise ValueError("Invalid page crop")
        bounds = (left, top, right, bottom)
        with tempfile.TemporaryDirectory(prefix="lumina-crop-") as directory:
            path = str(Path(directory) / "crop.png")
            source.crop(bounds).save(path)
            yield path, bounds, (width, height)


def map_crop_result(result: dict, bounds: tuple, original_size: tuple) -> dict:
    """Translate detection boxes and expand a crop-sized mask to page size."""
    left, top, right, bottom = bounds
    mapped = dict(result)
    for key in ("textDetections", "bubbleDetections"):
        if key in result:
            mapped[key] = []
            for detection in result[key]:
                box = detection["bbox"]
                x = max(0, box["x"])
                y = max(0, box["y"])
                x2 = min(right - left, box["x"] + box["w"])
                y2 = min(bottom - top, box["y"] + box["h"])
                if x2 > x and y2 > y:
                    mapped[key].append({**detection, "bbox": {**box, "x": x + left, "y": y + top, "w": x2 - x, "h": y2 - y}})
    if result.get("maskPath"):
        with Image.open(result["maskPath"]) as mask:
            if mask.size != (right - left, bottom - top):
                raise ValueError("Detection mask size does not match crop")
            full = Image.new("L", original_size, 0)
            full.paste(mask.convert("L"), (left, top))
            # Use an independent cache path; the cropped mask may be temporary.
            mapped["maskPath"] = save_mask(np.asarray(full), f"crop-page-{uuid4().hex}.png")
    return mapped


def detect(image_path: str, model: str = DEFAULT_MODEL, crop: dict | None = None) -> dict:
    """Run text/bubble detection on an image page."""
    if model not in MODELS:
        raise ValueError(f"Unknown detect model: {model}")
    if crop is None:
        return MODELS[model].detect(image_path)
    with cropped_image(image_path, crop) as (path, bounds, size):
        return map_crop_result(MODELS[model].detect(path), bounds, size)


def unload_models() -> None:
    """Release every loaded detect session (frees VRAM/RAM)."""
    for m in MODELS.values():
        try:
            m.unload()
        except Exception:
            pass
