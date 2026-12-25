import numpy as np
import pytest

from services.inpaint.mask_utils import has_mask_pixels_in_box


@pytest.mark.parametrize("model", ["lama", "lama_manga"])
def test_otsu_fallback_decision_ignores_mask_pixels_outside_target(model):
    mask = np.zeros((40, 50), dtype=np.uint8)
    mask[5:15, 2:12] = 255
    assert not has_mask_pixels_in_box(mask, (20, 10, 30, 20))


@pytest.mark.parametrize("model", ["lama", "lama_manga"])
def test_otsu_fallback_decision_uses_mask_pixels_inside_target(model):
    mask = np.zeros((40, 50), dtype=np.uint8)
    mask[12:14, 22:24] = 255
    assert has_mask_pixels_in_box(mask, (20, 10, 30, 20))
