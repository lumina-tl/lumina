import sys
from types import SimpleNamespace
from unittest.mock import MagicMock

import numpy as np
from PIL import Image

from services.detect.rfdetr_seg import model as rfdetr_model


def _detect_with_provider(monkeypatch, provider):
    run_options = MagicMock()
    monkeypatch.setitem(
        sys.modules,
        "onnxruntime",
        SimpleNamespace(RunOptions=lambda: run_options),
    )

    session = MagicMock()
    session.get_providers.return_value = [provider]
    session.get_inputs.return_value = [SimpleNamespace(type="tensor(float)")]
    session.run.return_value = []

    image = Image.new("RGB", (2, 2))
    monkeypatch.setattr(Image, "open", lambda _: image)
    monkeypatch.setattr(
        rfdetr_model.RfDetrSegModel, "_load_session", lambda _: session
    )
    monkeypatch.setattr(
        rfdetr_model, "image_tiles", lambda _: [(image, 0, 0)]
    )
    monkeypatch.setattr(
        rfdetr_model.prep, "preprocess", lambda _: (np.zeros((1,)), 2, 2)
    )
    monkeypatch.setattr(rfdetr_model.pp, "split_outputs", lambda *_: ([], [], []))
    monkeypatch.setattr(
        rfdetr_model.pp,
        "postprocess",
        lambda *_: ({"textDetections": []}, None),
    )
    monkeypatch.setattr(
        rfdetr_model, "merge_detections", lambda detections: detections
    )

    rfdetr_model.RfDetrSegModel().detect("image.png")
    return session.run.call_args.kwargs["run_options"], run_options


def test_directml_does_not_request_cuda_arena_shrinkage(monkeypatch):
    options, run_options = _detect_with_provider(
        monkeypatch, "DmlExecutionProvider"
    )

    assert options is None
    run_options.add_run_config_entry.assert_not_called()


def test_cuda_keeps_gpu_arena_shrinkage(monkeypatch):
    options, run_options = _detect_with_provider(
        monkeypatch, "CUDAExecutionProvider"
    )

    assert options is run_options
    run_options.add_run_config_entry.assert_called_once_with(
        "memory.enable_memory_arena_shrinkage", "gpu:0"
    )
