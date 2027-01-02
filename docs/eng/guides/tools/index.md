# Canvas tools

Choose a tool from the toolbar, then use it on the active page. The shortcut column shows defaults; customize some bindings in [Settings → Shortcuts](../shortcuts/index.md).

## Select and transform

Use **Select** (`V`) to choose, move, and transform page objects. Use **Lasso** (`L`) for a freeform area selection or **Rectangle** (`R`) for a rectangular one. These area-selection tools can be combined with Shift-drag to add and Alt-drag to subtract.

See [Selection tools](selection.md) for step-by-step instructions, the selection context bar, and right-click menus.

## Crop a page

Choose **Crop**, then click the active page on the canvas. Drag the crop frame's edges or corners, then select **Apply** or press Enter. Select **Cancel** or press Esc to discard the adjustment.

Zoom and pan remain available while adjusting the crop. The context bar follows the crop frame. Cropping affects only the active page and does not delete its image or layers. Detection, OCR, translation, inpainting, and generative fill operate within the crop. Existing content outside the crop remains in the project. Boxes crossing its edge are limited to the visible area during image processing. Detection boxes are hidden while adjusting the crop. Changing the crop marks pipeline stages for rerun. Use Crop again to adjust the frame or restore hidden areas. Export uses the crop bounds; save the project to retain them. Undo and redo also work for crop changes.

## Create and edit cleanup masks

Mask tools mark regions to clean or edit:

| Tool | Shortcut | Use |
| --- | --- | --- |
| Pen | `P` | Draw a cleanup mask stroke. |
| Brush | `B` | Paint on the active cleanup or inpaint mask. |
| Eraser | `E` | Remove painted portions from the active mask. |
| Bucket | `G` | Fill a connected region on the active mask. |
| Eyedropper | `I` | Sample a color from the page for painting. |
| Clone Stamp | `S` | Paint sampled page pixels onto the Cleanup layer. |

See [Mask tools](masks.md) for how to choose a mask, configure and apply each tool, and run cleanup. See [Clone Stamp](clone-stamp.md) for sampling and painting.

## Add text

Use **Text** (`T`) to create and format a free-text layer on the page. See [Text tool](text.md) for the workflow and how free text differs from dialogue text associated with OCR detections. To fit an existing text, image, or shape layer to a surface, use [Perspective transform (preview)](perspective.md).

Mask editing changes masks, not the underlying page image; run cleanup/inpainting to process a marked area. See [Layers](../layers/index.md) for page-content types.
