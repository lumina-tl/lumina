"""Generative-fill model registry."""
from __future__ import annotations

from .flux_2_klein_4b.model import Flux2Klein4BModel
from .cloud.cloudflare import CloudflareFlux2Klein4B

MODELS = {"flux_2_klein_4b": Flux2Klein4BModel()}
CLOUD_MODELS = {"flux_2_klein_4b": CloudflareFlux2Klein4B()}

def get_models_info() -> list[dict]:
    return [
        {
            "id": model_id,
            "name": model.name,
            "kind": "generative_fill",
            "ready": model.is_ready(),
            "size": model.size(),
            "prefer": model.prefer,
        }
        for model_id, model in MODELS.items()
    ]

def unload_models() -> None:
    for model in MODELS.values():
        model.unload()
