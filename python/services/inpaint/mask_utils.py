"""Helpers for safe inpaint masks and solid-background replacements."""
from __future__ import annotations

import cv2 as cv
import numpy as np


def has_mask_pixels_in_box(mask: np.ndarray, box_rect: tuple[int, int, int, int]) -> bool:
    bx0, by0, bx1, by1 = box_rect
    target = mask[max(0, by0):min(mask.shape[0], by1), max(0, bx0):min(mask.shape[1], bx1)]
    return target.size > 0 and cv.countNonZero(target) >= max(1, target.size // 100)

def vary_inpaint_mask(mask: np.ndarray, variant: int) -> np.ndarray:
    """Make up to six retry inputs distinct with subtle mask adjustments."""
    kernel = cv.getStructuringElement(cv.MORPH_ELLIPSE, (3, 3))
    if variant == 0:
        return cv.erode(mask, kernel)
    if variant == 1:
        return mask
    if variant == 2:
        return cv.dilate(mask, kernel)
    if variant == 3:
        return cv.erode(mask, kernel, iterations=2)
    if variant == 4:
        return cv.dilate(mask, kernel, iterations=2)
    return cv.GaussianBlur(mask, (3, 3), 0)


def build_solid_fill_patch(
    crop: np.ndarray,
    mask: np.ndarray,
    box_rect: tuple[int, int, int, int],
) -> np.ndarray | None:
    """Return a BGRA patch only when the unmasked bubble background is uniform."""
    bx0, by0, bx1, by1 = box_rect
    bx0 = max(0, min(crop.shape[1], bx0))
    bx1 = max(bx0, min(crop.shape[1], bx1))
    by0 = max(0, min(crop.shape[0], by0))
    by1 = max(by0, min(crop.shape[0], by1))
    if bx1 <= bx0 or by1 <= by0:
        return None

    region = crop[by0:by1, bx0:bx1]
    region_mask = mask[by0:by1, bx0:bx1]
    glyph_pixels = region_mask >= 128
    if np.count_nonzero(glyph_pixels) < 3:
        return None

    background = region[~glyph_pixels]
    if len(background) < max(20, int(region.shape[0] * region.shape[1] * 0.05)):
        return None

    lab = cv.cvtColor(background.reshape(-1, 1, 3), cv.COLOR_BGR2LAB).reshape(-1, 3)
    median_lab = np.median(lab, axis=0)
    distances = np.linalg.norm(lab.astype(np.float32) - median_lab, axis=1)
    if np.percentile(distances, 95) > 16:
        return None

    color = np.median(background, axis=0).astype(np.uint8)
    alpha = np.zeros(mask.shape, dtype=np.uint8)
    alpha[by0:by1, bx0:bx1] = region_mask
    alpha = cv.GaussianBlur(alpha, (0, 0), 2)

    pixels = np.empty_like(crop)
    pixels[:] = color
    return np.dstack((pixels, alpha))
