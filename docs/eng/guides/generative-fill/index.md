# Generative Fill

Generative Fill creates new image content inside a selected area, using a text prompt. Each generated result is clipped to its selection and added as a separate image layer, leaving the surrounding page untouched. New layers appear at the bottom of the layer stack, above the background and cleanup masks, and are locked by default. Unlock a layer in the Layers panel to edit it.

Choose a processing mode in **Settings → Generative Fill**:

- **Local** runs FLUX.2 Klein 4B on your device. Download the optional model first; it is about 5 GB and requires at least 4 GB of VRAM and 8 GB of system RAM.
- **Cloud** uses Cloudflare Workers AI. Your selected image area is sent to Cloudflare for processing; configure your Cloudflare account ID and API token in Settings first.

- [Set up a provider](setup.md) — select local or cloud processing.
- [Generate a fill](workflow.md) — select an area, write a prompt, and generate.
- [Prompts and results](prompts-and-results.md) — improve prompts, inspect output, and regenerate a result.

Generative Fill is optional. Detection, OCR, translation, and inpainting can be used without it. For local model execution details, see [Models](../models/index.md).
