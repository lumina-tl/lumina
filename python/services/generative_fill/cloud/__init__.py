"""Cloud generative-fill provider registry."""
from .cloudflare import CloudflareFlux2Klein4B

MODELS = {"flux_2_klein_4b": CloudflareFlux2Klein4B()}
