# The `.lmi` format

An `.lmi` file is a ZIP archive. Lumina reads the `project.json` manifest and extracts bundled assets when the project opens.

## Archive contents

A typical archive contains:

```text
project.json
pages/000-page.png
patches/000-000.png
cleanup/000.png
layers/000-image-layer-id.png
thumbnail.jpg
```

The names and entries vary with the project: patch and cleanup images are included only when present, image-layer assets are included when available, and the thumbnail is optional. Page images are copied into `pages/`; inpaint patches and cleanup raster data are stored separately; available image-layer files are bundled under `layers/` rather than relying on their original file paths.

The manifest stores format version, active page, non-secret project settings, page order, dimensions, non-destructive crop bounds, source filenames, text detections, layer data and typography, mask metadata, visibility, opacity, and references to archive assets. Detection overlay visibility is stored per page independently of individual detection visibility. Older projects without overlay visibility default to showing the overlay. API keys and provider secrets are not stored in the project.

## Compatibility and recovery

The current reader supports manifest `version: 1` and rejects missing or unsupported versions. Keep Lumina updated when opening projects created by a newer version. Preserve an untouched backup before modifying project archives manually; an invalid manifest or missing archive entries may prevent a page or asset from loading.

If a bundled image-layer asset is missing, the layer can be relinked in the [Layers panel](../sidebar/layers-panel.md). Keep a separate backup of important projects. Use [Save and Save As](working-with-projects.md) to preserve edits; rendered files created with [Export](../export/index.md) are not `.lmi` archives.
