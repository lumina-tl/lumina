"""Tests for utils.memory — memory pressure watchdog."""
from __future__ import annotations

import os
import time
from unittest.mock import patch, MagicMock

import pytest


def test_download_size_unknown_for_incomplete_metadata():
    from utils.download import estimated_download_size

    known = ("ogkalu/comic-text-and-bubble-detector", "detector.onnx")
    assert estimated_download_size([known]) == 168481531
    assert estimated_download_size([known, ("unknown", "file")]) is None
    assert estimated_download_size([]) is None


def test_model_registry_download_estimates_and_actual_size(monkeypatch, tmp_path):
    from main import _all_model_infos
    from schemas import ModelInfo
    from services.detect import MODELS

    monkeypatch.setenv("LUMINA_MODEL_DIR", str(tmp_path))
    infos = {(info["kind"], info["id"]): info for info in _all_model_infos()}
    assert all(info["download_size"] is not None for info in infos.values())
    assert infos[("generative_fill", "flux_2_klein_4b")]["download_size"] == 5025682497
    info = infos[("detect", "rtdetr")]
    assert info["size"] is None
    path = MODELS["rtdetr"].model_path
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_bytes(b"abc")
    info = next(i for i in _all_model_infos() if i["kind"] == "detect" and i["id"] == "rtdetr")
    assert info["size"] == 3
    assert ModelInfo.model_validate(info).download_size == 168481531


@pytest.mark.parametrize("endpoint", ["/models", "/model/check"])
def test_model_endpoints_registry_estimates_and_install_states(endpoint, monkeypatch, tmp_path):
    from fastapi.testclient import TestClient
    from main import app
    from services import detect, generative_fill, inpaint, ocr

    monkeypatch.setenv("LUMINA_MODEL_DIR", str(tmp_path))
    # Partial OCR installation must not replace the full-download estimate.
    ocr_model = ocr.MODELS["manga_ocr"]
    partial = ocr_model.model_dir / ocr_model.required_files[0]
    partial.parent.mkdir(parents=True, exist_ok=True)
    partial.write_bytes(b"partial")
    # A complete single-file model reports its actual installed size.
    ready = detect.MODELS["rtdetr"].model_path
    ready.parent.mkdir(parents=True, exist_ok=True)
    ready.write_bytes(b"abc")

    response = TestClient(app).get(endpoint)
    assert response.status_code == 200
    payload = response.json()
    infos = {(item["kind"], item["id"]): item for item in payload["models"]}
    expected_keys = (
        {("detect", key) for key in detect.MODELS}
        | {("ocr", key) for key in ocr.MODELS}
        | {("inpaint", key) for key in inpaint.MODELS}
        | {("generative_fill", key) for key in generative_fill.MODELS}
        | {("aux", "anglenet")}
    )
    assert set(infos) == expected_keys
    assert all(item["download_size"] is not None for item in infos.values())
    assert infos[("generative_fill", "flux_2_klein_4b")]["download_size"] == 5025682497
    assert infos[("detect", "rtdetr")]["ready"] is True
    assert infos[("detect", "rtdetr")]["size"] == 3
    assert infos[("ocr", "manga_ocr")]["ready"] is False
    assert infos[("ocr", "manga_ocr")]["size"] is None
    assert infos[("ocr", "manga_ocr")]["download_size"] == 461044189
    assert payload["cached"] is False
    # Cloud provider is not part of the local registry despite sharing its ID.
    cloud = generative_fill.CLOUD_MODELS["flux_2_klein_4b"]
    assert cloud.name != infos[("generative_fill", "flux_2_klein_4b")]["name"]
    assert all(item["name"] != cloud.name for item in infos.values())


def test_model_endpoint_missing_metadata_is_unknown(monkeypatch, tmp_path):
    from fastapi.testclient import TestClient
    from main import app
    from services import ocr

    monkeypatch.setenv("LUMINA_MODEL_DIR", str(tmp_path))
    monkeypatch.setattr(ocr.MODELS["manga_ocr"], "download_files", ["not-in-metadata"])
    response = TestClient(app).get("/models")
    assert response.status_code == 200
    info = next(item for item in response.json()["models"] if item["id"] == "manga_ocr")
    assert info["ready"] is False
    assert info["size"] is None
    assert info["download_size"] is None


# ---------------------------------------------------------------------------
# ModelTracker (pure logic, no native calls)
# ---------------------------------------------------------------------------

class TestModelTracker:
    """Unit tests for the LRU eviction tracker."""

    def _make_tracker(self, **kwargs):
        from utils.memory import ModelTracker
        defaults = dict(threshold=0.80, min_loaded=1, idle_ttl=0)
        defaults.update(kwargs)
        return ModelTracker(**defaults)

    def test_touch_and_snapshot(self):
        t = self._make_tracker()
        t.touch("detect")
        snap = t.snapshot()
        assert "detect" in snap
        # age should be near zero
        assert snap["detect"] < 1.0

    def test_eviction_skipped_when_env_set(self, monkeypatch):
        t = self._make_tracker()
        unload = MagicMock()
        t.register("detect", unload)
        t.touch("detect")

        monkeypatch.setenv("LUMINA_KEEP_MODELS", "1")
        with patch("utils.memory.get_memory_usage", return_value=(0.95, "vram")):
            evicted = t.evict_if_needed()

        assert evicted == 0
        unload.assert_not_called()

    def test_no_eviction_under_threshold(self):
        t = self._make_tracker()
        unload = MagicMock()
        t.register("detect", unload)
        t.touch("detect")

        with patch("utils.memory.get_memory_usage", return_value=(0.50, "vram")):
            evicted = t.evict_if_needed()

        assert evicted == 0
        unload.assert_not_called()

    def test_no_eviction_when_memory_unknown(self):
        t = self._make_tracker()
        unload = MagicMock()
        t.register("detect", unload)
        t.touch("detect")

        with patch("utils.memory.get_memory_usage", return_value=(None, "none")):
            evicted = t.evict_if_needed()

        assert evicted == 0
        unload.assert_not_called()

    def test_evicts_lru_over_threshold(self):
        t = self._make_tracker(min_loaded=1)
        u1 = MagicMock()
        u2 = MagicMock()
        t.register("detect", u1)
        t.register("ocr", u2)

        # detect is older (touched first, then time passes)
        t.touch("detect")
        time.sleep(0.01)
        t.touch("ocr")

        with patch("utils.memory.get_memory_usage", return_value=(0.90, "vram")):
            evicted = t.evict_if_needed()

        assert evicted >= 1
        u1.assert_called_once()
        u2.assert_not_called()

    def test_evicts_idle_models_over_process_ram_budget(self):
        t = self._make_tracker(ram_budget_gb=4, min_loaded=1)
        u1 = MagicMock()
        u2 = MagicMock()
        t.register("detect", u1)
        t.register("ocr", u2)
        t.touch("detect")
        time.sleep(0.01)
        t.touch("ocr")

        with (
            patch("utils.memory.get_memory_usage", return_value=(0.20, "ram")),
            patch("utils.memory._query_process_ram_bytes", return_value=5 * 1024**3),
        ):
            evicted = t.evict_if_needed()

        assert evicted == 1
        u1.assert_called_once()
        u2.assert_not_called()

    def test_ram_budget_is_clamped_to_minimum(self):
        t = self._make_tracker()
        t.set_ram_budget_gb(2)
        assert t.ram_budget_gb == 4

    def test_respects_min_loaded(self):
        t = self._make_tracker(min_loaded=2)
        u1 = MagicMock()
        u2 = MagicMock()
        t.register("detect", u1)
        t.register("ocr", u2)

        t.touch("detect")
        t.touch("ocr")

        with patch("utils.memory.get_memory_usage", return_value=(0.95, "vram")):
            evicted = t.evict_if_needed()

        # both registered, min_loaded=2 → nothing evicted
        assert evicted == 0

    def test_eviction_error_handled(self):
        t = self._make_tracker()
        u1 = MagicMock(side_effect=RuntimeError("unload failed"))
        u2 = MagicMock()
        t.register("detect", u1)
        t.register("ocr", u2)

        t.touch("detect")
        time.sleep(0.01)
        t.touch("ocr")

        with patch("utils.memory.get_memory_usage", return_value=(0.90, "vram")):
            evicted = t.evict_if_needed()

        # detect unload failed, but tracker didn't crash
        assert evicted >= 0

    def test_unregister_via_access_removal(self):
        """Evicted model removed from access dict."""
        t = self._make_tracker(min_loaded=0)
        u1 = MagicMock()
        t.register("detect", u1)
        t.touch("detect")

        with patch("utils.memory.get_memory_usage", return_value=(0.90, "vram")):
            t.evict_if_needed()

        snap = t.snapshot()
        assert "detect" not in snap


# ---------------------------------------------------------------------------
# get_memory_usage — native queries (may return None on CI)
# ---------------------------------------------------------------------------

class TestGetMemoryUsage:
    """Smoke tests for native memory queries."""

    def test_returns_tuple(self):
        from utils.memory import get_memory_usage
        ratio, source = get_memory_usage()
        assert source in ("vram", "ram", "none")
        if ratio is not None:
            assert 0.0 <= ratio <= 1.0

    def test_check_pressure(self):
        from utils.memory import check_pressure
        # No assertion on result — just ensure it doesn't crash
        result = check_pressure(threshold=0.99)
        assert isinstance(result, bool)

    def test_ram_query(self):
        from utils.memory import _query_ram
        if os.name == "nt":
            ratio = _query_ram()
            # Should return a float on Windows
            if ratio is not None:
                assert 0.0 <= ratio <= 1.0


# ---------------------------------------------------------------------------
# NVML probe (will be None on machines without NVIDIA GPU)
# ---------------------------------------------------------------------------

class TestNvmlProbe:
    def test_nvml_init_does_not_crash(self):
        from utils.memory import _init_nvml
        result = _init_nvml()
        assert isinstance(result, bool)

    def test_nvml_query(self):
        from utils.memory import _query_nvml
        ratio = _query_nvml()
        if ratio is not None:
            assert 0.0 <= ratio <= 1.0
