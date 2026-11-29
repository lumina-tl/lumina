"""Helpers for safe inpaint masks and solid-background replacements."""
from __future__ import annotations

import cv2 as cv
import numpy as np


def protect_box_corners(
    mask: np.ndarray,
    box_rect: tuple[int, int, int, int],
) -> np.ndarray:
    """Keep alpha out of rounded detection-box corners to preserve outlines."""
    bx0, by0, bx1, by1 = box_rect
    width = max(0, bx1 - bx0)
    height = max(0, by1 - by0)
    radius = min(round(min(width, height) * 0.30), (min(width, height) - 1) // 2)
    if radius < 2:
        return mask

    keep = np.full(mask.shape, 255, dtype=np.uint8)
    corners = (
        (bx0, by0, bx0 + radius, by0 + radius, bx0 + radius, by0 + radius),
        (bx1 - radius, by0, bx1, by0 + radius, bx1 - radius - 1, by0 + radius),
        (bx0, by1 - radius, bx0 + radius, by1, bx0 + radius, by1 - radius - 1),
        (
            bx1 - radius,
            by1 - radius,
            bx1,
            by1,
            bx1 - radius - 1,
            by1 - radius - 1,
        ),
    )
    for x0, y0, x1, y1, cx, cy in corners:
        x0, x1 = max(0, x0), min(mask.shape[1], x1)
        y0, y1 = max(0, y0), min(mask.shape[0], y1)
        if x1 <= x0 or y1 <= y0:
            continue
        yy, xx = np.ogrid[y0:y1, x0:x1]
        inside = ((xx + 0.5 - cx) ** 2 + (yy + 0.5 - cy) ** 2) <= radius**2
        keep[y0:y1, x0:x1] = np.where(inside, 255, 0).astype(np.uint8)
    return cv.bitwise_and(mask, keep)


def vary_inpaint_mask(mask: np.ndarray, variant: int) -> np.ndarray:
    """Make retry inputs distinct with a subtle one-pixel mask adjustment."""
    if variant == 0:
        kernel = cv.getStructuringElement(cv.MORPH_ELLIPSE, (3, 3))
        return cv.erode(mask, kernel)
    if variant == 2:
        kernel = cv.getStructuringElement(cv.MORPH_ELLIPSE, (3, 3))
        return cv.dilate(mask, kernel)
    return mask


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
    alpha = protect_box_corners(alpha, box_rect)

    pixels = np.empty_like(crop)
    pixels[:] = color
    return np.dstack((pixels, alpha))
