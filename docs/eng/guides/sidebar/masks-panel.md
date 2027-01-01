# Masks panel

Open **Masks** below the inspector to manage cleanup data on the active page. The list contains generated inpaint patches, older generative-fill patches, and—when created—a full-page **Cleanup** raster. New Generative Fill results appear as image layers instead. They are cleanup data, not ordinary text or image layers. See [Cleanup masks](../layers/masks.md) for what each type represents.

## Review and manage a mask

Selecting a dialogue layer on the canvas also selects its related inpaint patch. Open **Masks** to reveal the selected patch in the list. If several patches are linked, the newest is selected. Layers without a related patch clear the mask selection. Older projects are matched only when their source box identifies one detection unambiguously.

Click a patch row to select it and reveal its opacity slider. Drag the slider to preview a different compositing strength; the change is recorded when you release it. Use the eye icon to show or hide a mask. Click the trash icon to delete a patch.

Right-click an inpaint patch for **Retry inpaint**; right-click a generative-fill patch for **Regenerate fill**. Regenerating a fill requires the configured generation mode and, for local mode, its model. If needed, Lumina opens Generative Fill settings. Generative-fill prompts are reused for regeneration.

## Edit a patch

Click the pencil icon or double-click a patch row to enter **Mask Editing Mode**. The selected patch is outlined on the canvas. Use the toolbar's paint tools to edit its pixels; see [Mask tools](../tools/masks.md) for Brush, Eraser, and Bucket behavior.

The floating canvas bar identifies the active patch and provides:

- **Overlay** to toggle the tinted mask preview.
- **Retry** for an inpaint patch or **Regenerate** for a generative-fill patch.
- **Done** to leave mask editing mode.

Press `Escape` to exit. Selecting another patch while editing switches the mode to that patch; clicking the selected row again exits. The regular cleanup raster does not enter this patch-editing mode.

## Manage the cleanup raster

If no cleanup raster exists, choose **Add mask** to create one. Select its row to show opacity controls and **Clear** and **Delete** actions. **Clear** removes painted pixels but keeps the raster; **Delete** removes the raster. Use its eye icon to toggle visibility. Select the cleanup row, then use Brush, Eraser, or Bucket to paint directly on it; **Pen** creates a cleanup mask when needed.

See [Mask tools](../tools/masks.md) for painting and processing masks, and [Cleanup](../layers/masks.md) for how cleanup data is stored and composited.