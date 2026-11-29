import cv2 as cv
import numpy as np
import pytest

from services.inpaint.lama.model import LamaModel
from services.inpaint.lama_manga.model import LamaMangaModel
from services.inpaint.mask_utils import (
    build_solid_fill_patch,
    protect_box_corners,
    vary_inpaint_mask,
)


@pytest.mark.parametrize("model_type", [LamaModel, LamaMangaModel])
def test_solid_bubble_does_not_load_onnx_model(model_type, tmp_path, monkeypatch):
    image = np.full((120, 240, 3), 245, dtype=np.uint8)
    cv.putText(image, "TEST", (65, 74), cv.FONT_HERSHEY_SIMPLEX, 1, (20, 20, 20), 2)
    image_path = tmp_path / "bubble.png"
    cv.imwrite(str(image_path), image)
    model = model_type()

    def unexpected_model_load():
        pytest.fail("A solid bubble should not load the ONNX model")

    monkeypatch.setattr(model, "_load_session", unexpected_model_load)
    patches = model.inpaint(
        str(image_path),
        [{"x": 55, "y": 45, "w": 130, "h": 40, "type": "text_bubble"}],
        tmp_path / "patches",
    )

    assert len(patches) == 1
    assert (tmp_path / "patches" / "patch_000.png").is_file()


@pytest.mark.parametrize("model_type", [LamaModel, LamaMangaModel])
def test_non_bubble_still_uses_onnx_model(model_type, tmp_path, monkeypatch):
    image = np.full((120, 240, 3), 245, dtype=np.uint8)
    cv.putText(image, "TEST", (65, 74), cv.FONT_HERSHEY_SIMPLEX, 1, (20, 20, 20), 2)
    image_path = tmp_path / "caption.png"
    cv.imwrite(str(image_path), image)
    model = model_type()

    class FakeSession:
        def __init__(self):
            self.calls = 0

        def get_inputs(self):
            return [type("Input", (), {"name": "image"})()]

        def run(self, _outputs, _feed):
            self.calls += 1
            return [np.zeros((1, 3, 512, 512), dtype=np.float32)]

    session = FakeSession()
    monkeypatch.setattr(model, "_load_session", lambda: session)
    patches = model.inpaint(
        str(image_path),
        [{"x": 55, "y": 45, "w": 130, "h": 40, "type": "text_free"}],
        tmp_path / "patches",
    )

    assert len(patches) == 1
    assert session.calls == 1


@pytest.mark.parametrize("model_type", [LamaModel, LamaMangaModel])
def test_retry_variants_use_different_contexts(model_type, tmp_path, monkeypatch):
    image = np.full((160, 280, 3), 245, dtype=np.uint8)
    cv.putText(image, "TEST", (65, 74), cv.FONT_HERSHEY_SIMPLEX, 1, (20, 20, 20), 2)
    image_path = tmp_path / "retry.png"
    cv.imwrite(str(image_path), image)
    model = model_type()

    class FakeSession:
        def get_inputs(self):
            return [type("Input", (), {"name": "image"})()]

        def run(self, _outputs, _feed):
            return [np.zeros((1, 3, 512, 512), dtype=np.float32)]

    monkeypatch.setattr(model, "_load_session", lambda: FakeSession())
    boxes = [{"x": 55, "y": 45, "w": 130, "h": 40, "type": "text_bubble"}]
    outputs = [
        model.inpaint(
            str(image_path),
            boxes,
            tmp_path / f"variant-{variant}",
            variant=variant,
            force_ai=True,
        )[0]
        for variant in range(3)
    ]

    assert len({patch["bbox"]["w"] for patch in outputs}) == 3


def test_solid_fill_patch_uses_uniform_bubble_background_color():
    crop = np.full((60, 120, 3), (245, 245, 245), dtype=np.uint8)
    mask = np.zeros((60, 120), dtype=np.uint8)
    cv.putText(mask, "TEXT", (12, 42), cv.FONT_HERSHEY_SIMPLEX, 1, 255, 3)
    crop[mask > 0] = (20, 20, 20)

    patch = build_solid_fill_patch(crop, mask, (0, 0, 120, 60))

    assert patch is not None
    assert patch.shape == (60, 120, 4)
    assert tuple(patch[mask > 0][0, :3]) == (245, 245, 245)
    assert np.count_nonzero(patch[:, :, 3]) > 0


def test_protect_box_corners_leaves_box_center_untouched():
    mask = np.full((60, 100), 255, dtype=np.uint8)

    protected = protect_box_corners(mask, (10, 10, 90, 50))

    assert protected[10, 10] == 0
    assert protected[30, 50] == 255


def test_retry_mask_variants_change_mask_dilation():
    mask = np.zeros((20, 20), dtype=np.uint8)
    mask[8:12, 8:12] = 255

    assert np.count_nonzero(vary_inpaint_mask(mask, 0)) < np.count_nonzero(mask)
    assert np.count_nonzero(vary_inpaint_mask(mask, 1)) == np.count_nonzero(mask)
    assert np.count_nonzero(vary_inpaint_mask(mask, 2)) > np.count_nonzero(mask)


def test_solid_fill_patch_rejects_textured_background():
    crop = np.indices((60, 120)).sum(axis=0) % 2 * 80 + 80
    crop = np.repeat(crop[:, :, None], 3, axis=2).astype(np.uint8)
    mask = np.zeros((60, 120), dtype=np.uint8)
    cv.putText(mask, "TEXT", (12, 42), cv.FONT_HERSHEY_SIMPLEX, 1, 255, 3)

    assert build_solid_fill_patch(crop, mask, (0, 0, 120, 60)) is None
