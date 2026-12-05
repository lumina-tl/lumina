from pathlib import Path

from services.generative_fill.flux_2_klein_4b import config
from services.generative_fill.flux_2_klein_4b.postprocess import empirical_mu, patchify, position_ids, sigmas, unpatchify


def test_model_registry_uses_existing_flux_files(monkeypatch, tmp_path):
    from services.generative_fill.flux_2_klein_4b.model import Flux2Klein4BModel

    model = Flux2Klein4BModel()
    monkeypatch.setenv("LUMINA_MODEL_DIR", str(tmp_path))
    for name in config.REQUIRED_FILES:
        target = tmp_path / config.MODEL_DIR_NAME / name
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_bytes(b"x")
    assert model.is_ready()
    assert len(config.GRAPH_FILES) == 8
    assert config.MODEL_ID == "flux_2_klein_4b"


def test_empty_flux_session_cache_is_not_reported_as_loaded():
    from main import _is_model_loaded
    from services.generative_fill.flux_2_klein_4b.model import Flux2Klein4BModel

    model = Flux2Klein4BModel()
    assert not _is_model_loaded(model)
    model._sessions["transformer"] = object()
    assert _is_model_loaded(model)
    model.unload()
    assert not _is_model_loaded(model)


def test_flux_arena_shrinkage_is_enabled_only_for_cuda(monkeypatch):
    from services.generative_fill.flux_2_klein_4b.model import Flux2Klein4BModel
    import utils.runtime

    calls = []

    class RunOptions:
        def add_run_config_entry(self, key, value):
            calls.append((key, value))

    class Ort:
        pass

    Ort.RunOptions = RunOptions
    monkeypatch.setattr(utils.runtime, "ort", Ort)
    model = Flux2Klein4BModel()
    assert model._run_options(type("Session", (), {"get_providers": lambda self: ["CPUExecutionProvider"]})()) is None
    assert model._run_options(type("Session", (), {"get_providers": lambda self: ["CUDAExecutionProvider"]})()) is not None
    assert calls == [("memory.enable_memory_arena_shrinkage", "gpu:0")]


def test_bundled_vae_stats_are_valid():
    import numpy as np
    sidecar = Path(__file__).resolve().parents[1] / "services" / "generative_fill" / "flux_2_klein_4b" / config.SIDECAR_STATS
    with np.load(sidecar) as stats:
        assert stats["running_mean"].shape == (1, 128, 1, 1)
        assert stats["running_var"].shape == (1, 128, 1, 1)
        assert np.isfinite(stats["running_mean"]).all()
        assert np.isfinite(stats["running_var"]).all()


def test_latent_geometry_and_schedule():
    latents = __import__("numpy").arange(768, dtype="float32").reshape(1, 32, 4, 6)
    assert (unpatchify(patchify(latents)) == latents).all()
    assert position_ids(2, 3)[0, -1].tolist() == [0, 1, 2, 0]
    schedule = sigmas(4, {"use_dynamic_shifting": True, "time_shift_type": "exponential"}, 256)
    assert schedule.shape == (4,)
    assert (schedule[:-1] > schedule[1:]).all()
    assert empirical_mu(256, 4) > 0
