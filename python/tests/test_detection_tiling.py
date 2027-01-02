from pathlib import Path

import pytest
from PIL import Image

from services.detect import cropped_image, detect, map_crop_result

from services.detect.tiling import TILE_SIZE, image_tiles, merge_detections


def test_long_image_tiles_cover_full_height_with_overlap():
    image = Image.new("RGB", (800, 11000))
    tiles = image_tiles(image)

    assert len(tiles) > 1
    assert max(tile.height for tile, _, _ in tiles) <= TILE_SIZE
    assert tiles[0][1:] == (0, 0)
    assert tiles[-1][2] + tiles[-1][0].height == image.height
    assert tiles[1][2] < tiles[0][0].height
    assert tiles[1][2] > 0


def test_short_image_is_not_cropped_or_resized():
    image = Image.new("RGB", (800, 1200))

    tiles = image_tiles(image)

    assert len(tiles) == 1
    assert tiles[0][0].size == image.size


def test_merge_detections_suppresses_same_box_even_when_types_differ():
    detections = [
        {
            "bbox": {"x": 10, "y": 20, "w": 30, "h": 40},
            "type": "text_free",
            "confidence": 0.8,
        },
        {
            "bbox": {"x": 11, "y": 20, "w": 30, "h": 40},
            "type": "text_free",
            "confidence": 0.9,
        },
        {
            "bbox": {"x": 11, "y": 20, "w": 30, "h": 40},
            "type": "text_bubble",
            "confidence": 0.7,
        },
    ]

    merged = merge_detections(detections)

    assert len(merged) == 1
    assert merged[0]["confidence"] == 0.9


def test_crop_pixels_bounds_and_cleanup(tmp_path):
    source = tmp_path / "source.png"
    image = Image.new("RGB", (8, 6), "white")
    image.putpixel((2, 1), (255, 0, 0))
    image.save(source)
    with cropped_image(str(source), {"x": 1.2, "y": 0.8, "w": 3.1, "h": 2.4}) as (path, bounds, size):
        assert bounds == (1, 0, 5, 4)
        assert size == (8, 6)
        with Image.open(path) as cropped:
            assert cropped.size == (4, 4)
            assert cropped.getpixel((1, 1)) == (255, 0, 0)
    assert not Path(path).exists()
    assert source.exists()


def test_map_crop_boxes_and_mask(tmp_path):
    mask_path = tmp_path / "mask.png"
    mask = Image.new("L", (3, 2), 0)
    mask.putpixel((1, 0), 255)
    mask.save(mask_path)
    box = {"bbox": {"x": 1, "y": 0, "w": 1, "h": 1}}
    result = {"textDetections": [box], "bubbleDetections": [box], "maskPath": str(mask_path)}
    mapped = map_crop_result(result, (2, 3, 5, 5), (8, 7))
    assert mapped["textDetections"][0]["bbox"] == {"x": 3, "y": 3, "w": 1, "h": 1}
    assert mapped["bubbleDetections"][0]["bbox"]["x"] == 3
    assert box["bbox"]["x"] == 1
    with Image.open(mapped["maskPath"]) as full:
        assert full.size == (8, 7)
        assert full.getpixel((3, 3)) == 255
        assert full.getpixel((0, 0)) == 0
    with pytest.raises(ValueError, match="mask size"):
        map_crop_result(result, (0, 0, 2, 2), (8, 7))


def test_detection_boxes_are_clipped_to_crop():
    result = {"textDetections": [
        {"bbox": {"x": -5, "y": 1, "w": 9, "h": 9}},
        {"bbox": {"x": 20, "y": 20, "w": 1, "h": 1}},
    ]}
    mapped = map_crop_result(result, (10, 20, 15, 25), (30, 30))
    assert mapped["textDetections"] == [{"bbox": {"x": 10, "y": 21, "w": 4, "h": 4}}]


def test_crop_ocr_and_inpaint_requests(tmp_path, monkeypatch):
    import main
    from schemas import OcrRequest, InpaintRequest
    import services.ocr

    source = tmp_path / "page.png"
    Image.new("RGB", (10, 8), "white").save(source)
    mask = tmp_path / "mask.png"
    Image.new("L", (10, 8), 255).save(mask)
    crop = {"x": 2, "y": 1, "w": 5, "h": 4}
    boxes = [{"x": 0, "y": 0, "w": 1, "h": 1}, {"x": 1, "y": 2, "w": 4, "h": 2}]

    def fake_ocr(path, local, **kwargs):
        with Image.open(path) as image:
            assert image.size == (5, 4)
        assert local == [{"x": 0, "y": 1, "w": 3, "h": 2}]
        return ["text"]
    monkeypatch.setattr(services.ocr, "ocr_boxes", fake_ocr)
    assert [(r.index, r.text) for r in main._run_ocr(OcrRequest(imagePath=str(source), boxes=boxes, crop=crop))] == [(1, "text")]

    def fake_inpaint(method, args, progress=None):
        with Image.open(args["mask_path"]) as cropped_mask:
            assert cropped_mask.size == (5, 4)
        assert args["boxes"][0]["x"] == 0
        return [{"bbox": {"x": 0, "y": 1, "w": 3, "h": 2}, "sourceBox": {"x": 0, "y": 1, "w": 3, "h": 2}}]
    monkeypatch.setattr(main._inpaint_worker, "call", fake_inpaint)
    patches = main._run_inpaint(InpaintRequest(imagePath=str(source), boxes=boxes, maskPath=str(mask), crop=crop))
    assert patches[0]["bbox"] == {"x": 2, "y": 2, "w": 3, "h": 2}
    assert patches[0]["sourceBox"] == patches[0]["bbox"]


def test_cloud_fill_receives_only_crop(tmp_path, monkeypatch):
    import main
    from schemas import GenerativeFillRequest
    from services import generative_fill

    source = tmp_path / "page.png"
    Image.new("RGB", (10, 8), "red").save(source)
    class Model:
        def generate(self, path, boxes, prompt, **kwargs):
            with Image.open(path) as image:
                assert image.size == (5, 4)
            assert boxes == [{"x": 0, "y": 1, "w": 3, "h": 2}]
            assert kwargs["cloud"]["provider"] == "cloudflare"
            return [{"bbox": boxes[0], "imagePath": "patch.png"}]
    monkeypatch.setitem(generative_fill.CLOUD_MODELS, "test", Model())
    monkeypatch.setattr(main, "_keep_one_hot", lambda kind: None)
    response = main.generative_fill(GenerativeFillRequest(
        imagePath=str(source), boxes=[{"x": 1, "y": 2, "w": 4, "h": 2}],
        crop={"x": 2, "y": 1, "w": 5, "h": 4}, prompt="fill", model="test",
        cloud={"mode": "cloud", "provider": "cloudflare"},
    ))
    assert response.results[0].bbox.model_dump() == {"x": 2, "y": 2, "w": 3, "h": 2}


def test_merge_detections_suppresses_near_contained_duplicate():
    detections = [
        {
            "bbox": {"x": 10, "y": 20, "w": 100, "h": 80},
            "type": "text_free",
            "confidence": 0.9,
        },
        {
            "bbox": {"x": 15, "y": 25, "w": 70, "h": 60},
            "type": "text_free",
            "confidence": 0.8,
        },
    ]

    merged = merge_detections(detections)

    assert len(merged) == 1
    assert merged[0]["confidence"] == 0.9
