# Cleanup mask tools

Cleanup masks mark parts of the page for inpainting; painting a mask does not itself change the page image. Choose a tool from the toolbar and paint or click on the active page. Use **Undo** to reverse a stroke or fill.

## Choose the mask to edit

Choose **Pen** (`P`) to create a cleanup raster, then paint with **Brush** (`B`), **Eraser** (`E`), or **Bucket** (`G`). To edit an existing inpaint or generative-fill patch, select it in the Masks panel and enter [Mask Editing Mode](../sidebar/masks-panel.md#edit-a-patch) with its pencil button or by double-clicking the row. Brush, Eraser, and Bucket then edit the selected patch. To paint on an existing cleanup raster, select its row; patch editing mode is not used for the cleanup raster.

## Paint a stroke

1. Choose **Pen** to create a cleanup mask, or select an existing mask in the Masks panel.
2. Choose **Brush** to add painted coverage or **Eraser** to remove it.
3. Drag on the page to paint or erase. Hold **Alt** temporarily to sample a color with the eyedropper instead.
4. Use `[` and `]` to decrease or increase brush size. Adjust the mask's color and opacity using the paint controls.

The mask panel lets you show or hide masks, adjust opacity, select one to edit, and remove it. See [Masks panel](../sidebar/masks-panel.md) for those controls.

## Fill a region

Choose **Bucket** (`G`) and click within a connected region. The fill uses the paint color and opacity, and its boundary is determined by color similarity and the bucket's contiguous setting. On a selected inpaint mask, the bucket fills matching areas of that mask based on the page composite.

## Sample a color

Choose **Eyedropper** (`I`) and click the page to sample its composite color; Lumina switches back to Brush. Alternatively, hold **Alt** while using another paint tool to sample temporarily without changing tools. The sampled color becomes the paint color.

## Process the mask

After marking the area, run cleanup/inpainting to process it. Review the result and edit, hide, or remove the mask as needed. See [Layers](../layers/index.md) for mask behavior and [Selection tools](selection.md) for marking an area without painting.