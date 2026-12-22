# Lumina — Illuminate every story

Lumina is a free, open-source desktop app for translating manga, manhwa, and manhua while keeping the workflow editable from detection through lettering.

Browse the [English documentation](docs/eng/index.md), or, if you prefer a web-based version, visit the [Documentation website](https://lumina.navierr.dev).

<a id="announcement"></a>
> [!NOTE]
> After v0.8.0, I’ll focus on fixing bugs and improving the UX, especially for typesetting. I’ll use Lumina regularly and fix issues as I come across them.
>
> Updates will continue and may include new features, but bugs and UX come first. If you find a bug or UX issue, please [open an issue](https://github.com/lumina-tl/lumina/issues). I’ll push fixes as they’re ready, so Nightly users can get them sooner. See the [update guide](docs/eng/update/index.md) for details.

![Lumina main interface](showcase/screenshot.png)

## Features

- **End-to-end translation workflow** — detect text, run OCR, translate dialogue with page context, clean the artwork, and typeset text. Run the full pipeline or individual stages; inspect and edit results between steps. See [Translation](docs/eng/guides/translation/index.md), [Layers](docs/eng/guides/layers/index.md), and [Export](docs/eng/guides/export/index.md).
- **Editable selection and cleanup** — select objects or regions, paint cleanup masks, run inpainting, and edit individual results instead of flattening the working document. See [Tools](docs/eng/guides/tools/index.md) and [Cleanup masks](docs/eng/guides/layers/masks.md).
- **Generative Fill** — generate new content within a selected area using local FLUX.2 Klein or Cloudflare Workers AI. See [Generative Fill](docs/eng/guides/generative-fill/index.md).
- **Typography and Font Market** — format dialogue and free text with rich text controls, browse and install fonts from the built-in Font Market. See [Type inspector](docs/eng/guides/sidebar/type/index.md).
- **Layered projects and flexible export** — save editable projects as `.lmi`; export pages and documents, or create PSD files with editable text and artboards. See [Project files](docs/eng/guides/project-files/index.md) and [Export](docs/eng/guides/export/index.md).
- **Local inference and resource controls** — run detection, OCR, and inpainting models locally with ONNX Runtime; choose supported GPU execution providers or CPU and manage model memory. Translation requests go to the configured provider. See [Models](docs/eng/guides/models/index.md).
- **Windows and Linux** — choose a Windows DirectML or CUDA installer, or a Linux CPU or CUDA AppImage. See [Installation](#installation).

## Workflow

```text
Open pages → Detect text → Run OCR → Translate → Clean artwork → Typeset → Review and export
```

The stages can be run separately, and their results remain available for correction in the project.

## Installation

Download the latest release from [GitHub Releases](https://github.com/lumina-tl/lumina/releases).

- **Windows:** Choose `Lumina-Setup-DML-<version>.exe` for compatible DirectX 12 GPUs (AMD, Intel, or NVIDIA), or `Lumina-Setup-CUDA-<version>.exe` for NVIDIA GPUs. CPU fallback is available when supported acceleration cannot be used.
- **Linux:** Choose `Lumina-CPU-<version>-linux-x86_64.AppImage` for CPU or `Lumina-CUDA-<version>-linux-x86_64.AppImage` for NVIDIA CUDA. Both support Wayland and X11.

CUDA packages download and verify the required runtime on first launch. Linux AppImages can be integrated with desktop launchers and `.lmi` file associations using `scripts/install-linux-appimage.sh`.

## Localization

Want to help translate Lumina or its documentation? See the [localization guide](docs/eng/development/localization.md) for adding an application interface language or a documentation language.

## Contributing

Contributions are welcome. See [CONTRIBUTING.md](CONTRIBUTING.md) for development setup, workflow, and pull request guidance.

## Development

Start with the [development guide](docs/eng/development/index.md) for source setup, architecture, testing, and packaging.

## License

Lumina's source code and application bundle are released under the [MIT License](LICENSE). Model files are distributed separately and may have their own license terms or usage restrictions. Review each model's license before downloading or using it.
