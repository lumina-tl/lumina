# Models

Lumina uses local models for detection, OCR, inpainting, and optional generative fill. Choose a model for each task in **Settings → Models**; translation uses the separately configured provider described in [Translation](../translation/index.md).

- [Choosing models](choosing-models.md) — practical recommendations by task and source language.
- [Installing and managing models](installation.md) — select, download, remove, and locate model files.
- [Execution providers](execution-providers.md) — CPU, CUDA, DirectML, and `LUMINA_EP`.
- [Memory management](memory.md) — resource use and the model RAM target.
- [Generative Fill](../generative-fill/index.md) — using the local model or Cloudflare mode.

For example, to change OCR: open **Settings → Models**, select the **OCR** section, click a model to view its description, then download it if it is missing. Select it for use; selecting a model and downloading it are separate actions. The pipeline can use only models that are installed and ready.

Models are not bundled with Lumina and each has its own license. Check the [README](../../../../README.md#license) and the model description in Settings before downloading or using one.
