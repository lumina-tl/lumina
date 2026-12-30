# Photoshop (PSD) project

PSD is not a format choice in the export modal. Use **File → Save As**, then choose one PSD with page artboards or separate numbered PSD files (`01.psd`, `02.psd`, and so on), one per page. The same dialog also offers saving as a Lumina `.lmi` project. If the project is already saved as PSD, **Save** rebuilds the document or numbered files in the selected destination. PSD save includes all pages in the project.

## Document structure

Each page becomes a Photoshop artboard, arranged in a grid of up to four columns with spacing between pages. Within each artboard:

- The original page image is a raster **Background** layer.
- Visible inpaint patches and cleanup-mask content are composited into one raster **Cleanup** layer; masks are not retained as separate editable mask layers.
- Visible image layers and vector shapes are exported as raster layers, with their rotation and placement preserved.
- Text layers remain editable Photoshop text and include a raster preview rendered with Lumina's canvas renderer. The translated text is used when present; otherwise the source text is used. Lumina maps text position, rotation, box dimensions, alignment, and supported character styling into the PSD. Export uses Lumina's auto-fit width preset and vertical alignment to keep line breaks and placement closer to the canvas. `ag-psd` has incomplete text-engine support, so Photoshop may still prompt to update text layers; verify exported files in Photoshop.

## Fonts and limitations

Fonts are written using their PostScript names when available. If Lumina cannot find the PostScript name, it derives one from the family name; missing family information falls back to Arial. The font must be installed in the application that opens the PSD for the text to render as intended.

Perspective transforms are not preserved as native Photoshop transforms. Image and shape layers export as raster layers using their current bounds and rotation; text exports as editable Photoshop text using its bounds and rotation, plus a raster preview. The perspective distortion itself is not applied, so the PSD may not visually match a perspective-transformed layer in Lumina. Keep an `.lmi` project to preserve and continue editing the Lumina perspective transform.

PSD also does not preserve Lumina's full project structure or separate editable mask data. Keep an `.lmi` project when you need to continue editing the original Lumina project. See [Working with projects](working-with-projects.md) for saving an editable Lumina project.
