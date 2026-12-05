"""FLUX latent geometry and scheduler helpers."""
from __future__ import annotations

import numpy as np


def patchify(latents: np.ndarray) -> np.ndarray:
    batch, channels, height, width = latents.shape
    if height % 2 or width % 2:
        raise ValueError("Latent dimensions must be divisible by two")
    return latents.reshape(batch, channels, height // 2, 2, width // 2, 2).transpose(0, 1, 3, 5, 2, 4).reshape(batch, channels * 4, height // 2, width // 2)


def unpatchify(latents: np.ndarray) -> np.ndarray:
    batch, channels, height, width = latents.shape
    return latents.reshape(batch, channels // 4, 2, 2, height, width).transpose(0, 1, 4, 2, 5, 3).reshape(batch, channels // 4, height * 2, width * 2)


def position_ids(height: int, width: int, t: int = 0) -> np.ndarray:
    y, x = np.meshgrid(np.arange(height), np.arange(width), indexing="ij")
    return np.stack((np.full_like(y, t), y, x, np.zeros_like(y)), axis=-1).reshape(1, height * width, 4).astype(np.int64)


def empirical_mu(image_seq_len: int, steps: int) -> float:
    a1, b1 = 8.73809524e-05, 1.89833333
    a2, b2 = 0.00016927, 0.45666666
    if image_seq_len > 4300:
        return float(a2 * image_seq_len + b2)
    m200, m10 = a2 * image_seq_len + b2, a1 * image_seq_len + b1
    a = (m200 - m10) / 190
    return float(a * steps + m200 - 200 * a)


def sigmas(steps: int, config: dict, image_seq_len: int) -> np.ndarray:
    if steps < 1 or steps > 20:
        raise ValueError("Inference steps must be between 1 and 20")
    values = np.linspace(1.0, 1.0 / steps, steps, dtype=np.float64)
    if config.get("use_dynamic_shifting"):
        mu = empirical_mu(image_seq_len, steps)
        if config.get("time_shift_type") == "linear":
            return mu * values / (1 + (mu - 1) * values)
        exp_mu = np.exp(mu)
        return exp_mu / (exp_mu + (1 / values - 1))
    shift = float(config.get("shift", 1.0))
    return shift * values / (1 + (shift - 1) * values)
