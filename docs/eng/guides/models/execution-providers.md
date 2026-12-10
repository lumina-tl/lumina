# Execution providers

An execution provider determines whether ONNX Runtime runs a model on the CPU or a supported GPU. The active provider is shown in the model's **GPU Accel** status in **Settings → Models**. A CPU badge can mean CPU was selected, the model is CPU-only, or the installed runtime does not provide the preferred GPU provider; check the accompanying reason.

## Pick a provider

- **Auto** (`LUMINA_EP=auto`) tries CUDA, then DirectML, then CPU, subject to the installed runtime and model support.
- **CUDA** (`LUMINA_EP=cuda`) prefers NVIDIA CUDA and falls back to CPU, not DirectML.
- **DirectML** (`LUMINA_EP=dml`) requests DirectML on supported Windows hardware.
- **CPU** (`LUMINA_EP=cpu`) disables GPU execution.

The environment variable overrides runtime preference. Not every model uses every provider: for example, some OCR models run their vision encoder on GPU but keep the autoregressive decoder on CPU, and some inpainting models are CPU-only on DirectML systems.

CUDA and DirectML ONNX Runtime packages cannot coexist in one Python environment. Windows installers include either the universal DirectML runtime or the NVIDIA CUDA runtime; Linux CUDA packages require supported NVIDIA drivers. For source builds, install one provider package per environment. See [GPU acceleration in the README](../../../../README.md#gpu-acceleration), [Choosing models](choosing-models.md), and [Memory management](memory.md).
