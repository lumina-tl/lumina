# Choosing models

Open **Settings → Models** and choose a task tab: **Detect**, **OCR**, **Inpaint**, or **Generative Fill**. Select a model row to review its capabilities, license notes, download size, and runtime status. **Ready** means its files are installed; **Missing** means it must be downloaded before use. Recommended and default labels indicate Lumina's suggested starting point, not permission to use a model for every purpose.

## Detection

- **`rtdetr`** — general-purpose default detector for comic text.
- **`rfdetr_seg`** — produces text segmentation masks that can improve cleanup precision. Its training data imposes academic, non-commercial research restrictions.

## OCR

- **`manga_ocr`** — Japanese-only OCR suited to manga lettering.
- **`baberu`** — multilingual Japanese, Chinese, and English OCR tuned for manga bubbles.
- **`ppocrv6`** — supports 50+ languages and reads horizontal lines efficiently; it may struggle with rotated or stylized manga lettering.

For rotated Japanese lettering, try `manga_ocr` or `baberu`; for long horizontal lines, try `ppocrv6`.

## Inpainting

- **`lama_manga`** — recommended for manga screentones and line art.
- **`lama`** — general-purpose alternative.

## Generative Fill

- **`flux_2_klein_4b`** — optional local image-generation model, approximately 5 GB to download. It requires at least 4 GB of VRAM and 8 GB of system RAM.
- **Cloudflare Workers AI** — separate cloud processing mode; it does not use the local model file.

See [Generative Fill](../generative-fill/index.md) for setup and workflow details.

## Check model licenses

Model weights are distributed separately from Lumina and may have license terms or usage restrictions that differ from Lumina's MIT license. In **Settings → Models**, read the selected model's license notes before downloading or using it, and check the upstream model and training-data terms where linked. Some models are restricted to specific uses, including academic, non-commercial research. Do not assume a model is available for commercial use just because it is listed in Lumina.

Choosing a model does not automatically install it. Download missing files from its Settings panel and confirm it is marked **Ready**. See [Installing and managing models](installation.md), [Execution providers](execution-providers.md), and [Lumina's license](../../../../README.md#license).