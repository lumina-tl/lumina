"""Manga-finetuned LaMa. Same pipeline as lama/, manga-tuned weights."""
from __future__ import annotations

import time
from pathlib import Path
from typing import Callable, Optional

import cv2 as cv
import numpy as np

from utils.logger import log

from ..base import BaseInpaintModel, _cache_dir
from .config import CONTEXT_PAD, MODEL_FILENAME, MODEL_ID, PREFER
from . import postprocess as pp
from . import preprocess as prep
from ..mask_utils import (
    build_solid_fill_patch,
    protect_box_corners,
    vary_inpaint_mask,
)


class LamaMangaModel(BaseInpaintModel):
    """LaMa Manga inpainter; one RGBA patch PNG per box."""

    name = "LaMa Manga"
    model_id = MODEL_ID
    model_filename = MODEL_FILENAME
    prefer = PREFER

    def inpaint(
        self,
        image_path: str,
        boxes: list[dict],
        output_dir: Optional[Path] = None,
        mask_path: Optional[str] = None,
        on_progress: Optional[Callable[[int, int], None]] = None,
        variant: int = 1,
        force_ai: bool = False,
    ) -> list[dict]:
        session = None
        img = cv.imread(image_path)  # BGR
        if img is None:
            raise ValueError(f"Cannot read image: {image_path}")
        h, w = img.shape[:2]
        log.debug(f"Inpaint input: {image_path} ({w}x{h}), {len(boxes)} box(es)")

        # Full-page text mask; falls back to Otsu when missing/empty.
        page_mask = None
        if mask_path:
            if Path(mask_path).is_file():
                loaded = cv.imread(mask_path, cv.IMREAD_GRAYSCALE)
                if loaded is not None:
                    if loaded.shape[:2] != (h, w):
                        loaded = cv.resize(
                            loaded, (w, h), interpolation=cv.INTER_NEAREST
                        )
                    page_mask = loaded
                else:
                    log.warn(
                        f"mask_path unreadable, falling back to heuristic mask: {mask_path}"
                    )
            else:
                log.warn(
                    f"mask_path not found, falling back to heuristic mask: {mask_path}"
                )

        if output_dir is None:
            src = Path(image_path)
            stamp = f"{time.strftime('%Y%m%d-%H%M%S')}-{time.time_ns()}"
            output_dir = _cache_dir() / f"{src.stem}_inpaint_{stamp}"
        output_dir = Path(output_dir)
        output_dir.mkdir(parents=True, exist_ok=True)

        patches: list[dict] = []

        # Pre-compute padded crops to detect neighbouring boxes.
        padded_crops: list[tuple[int, int, int, int]] = []
        context_pad = CONTEXT_PAD + (variant - 1) * 16
        for box in boxes:
            cx0 = max(0, int(box["x"]) - context_pad)
            cy0 = max(0, int(box["y"]) - context_pad)
            cx1 = min(w, int(box["x"] + box["w"]) + context_pad)
            cy1 = min(h, int(box["y"] + box["h"]) + context_pad)
            padded_crops.append((cx0, cy0, cx1, cy1))

        def _has_neighbor(idx: int) -> bool:
            ax0, ay0, ax1, ay1 = padded_crops[idx]
            for j, (bx0, by0, bx1, by1) in enumerate(padded_crops):
                if j == idx:
                    continue
                if ax0 < bx1 and ax1 > bx0 and ay0 < by1 and ay1 > by0:
                    return True
            return False

        for i, box in enumerate(boxes):
            x0 = max(0, int(box["x"]) - context_pad)
            y0 = max(0, int(box["y"]) - context_pad)
            x1 = min(w, int(box["x"] + box["w"]) + context_pad)
            y1 = min(h, int(box["y"] + box["h"]) + context_pad)
            if x1 - x0 < 2 or y1 - y0 < 2:
                if on_progress:
                    on_progress(i + 1, len(boxes))
                continue

            crop = img[y0:y1, x0:x1]

            # Text box coords relative to crop — constrains mask to text region.
            box_rect = (
                int(box["x"]) - x0,
                int(box["y"]) - y0,
                int(box["x"]) + int(box["w"]) - x0,
                int(box["y"]) + int(box["h"]) - y0,
            )
            if page_mask is not None:
                mask = page_mask[y0:y1, x0:x1].copy()
                # Model missed this box (no mask pixels) -> heuristic fallback
                if cv.countNonZero(mask) < max(1, mask.size // 100):
                    log.debug(
                        f"Empty model mask for box {i}, using heuristic mask"
                    )
                    mask = prep.build_mask(crop, box_rect)
            else:
                mask = prep.build_mask(crop, box_rect)
            if box.get("type"):
                mask = protect_box_corners(mask, box_rect)
            if force_ai:
                mask = vary_inpaint_mask(mask, variant)

            patch = None
            if not force_ai and box.get("type") == "text_bubble":
                patch = build_solid_fill_patch(crop, mask, box_rect)
                if patch is not None:
                    log.debug(f"Inpaint box {i}: solid bubble fill")

            if patch is None:
                if session is None:
                    session = self._load_session()
                img_sq, mask_sq, nw, nh, pad_x, pad_y = prep.letterbox(crop, mask)
                image_blob, mask_blob = prep.make_blobs(img_sq, mask_sq)

                feed: dict = {}
                ins = session.get_inputs()
                mask_inputs = [i for i in ins if "mask" in i.name.lower()]
                if len(mask_inputs) == 1:
                    for inp in ins:
                        feed[inp.name] = (
                            mask_blob if inp is mask_inputs[0] else image_blob
                        )
                else:
                    # Fallback: export without a "mask"-named input — feed by order.
                    feed[ins[0].name] = image_blob
                    if len(ins) > 1:
                        feed[ins[1].name] = mask_blob

                log.debug(f"Inpaint box {i}: crop({x1-x0}x{y1-y0}) feed{[(k, list(v.shape)) for k, v in feed.items()]}")
                output = np.asarray(session.run(None, feed)[0])[0]  # CHW
                log.debug(f"Inpaint box {i}: output{list(output.shape)}")
                patch = pp.compose_patch(output, mask, nw, nh, pad_x, pad_y, box_rect, clamp=_has_neighbor(i))
                if box.get("type"):
                    patch[:, :, 3] = protect_box_corners(patch[:, :, 3], box_rect)

            patch_path = output_dir / f"patch_{i:03d}.png"
            cv.imwrite(str(patch_path), patch)

            patches.append(
                {
                    "bbox": {"x": x0, "y": y0, "w": x1 - x0, "h": y1 - y0},
                    "imagePath": str(patch_path),
                    "sourceBox": {
                        "x": int(box["x"]),
                        "y": int(box["y"]),
                        "w": int(box["w"]),
                        "h": int(box["h"]),
                    },
                    "sourceType": box.get("type"),
                }
            )
            if on_progress:
                on_progress(i + 1, len(boxes))

        log.info(f"Inpaint complete: {len(patches)} patch(es) -> {output_dir}")
        return patches
