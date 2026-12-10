# Cleanup masks

Cleanup data is separate from dialogue, free text, and image layers. The [Masks panel](../sidebar/masks-panel.md) lists generated patches and the optional full-page cleanup raster. Use it to inspect, adjust, edit, retry, or remove cleanup work.

## Inpaint patches

An inpaint patch stores a generated replacement for one processed area. Patches remain separate, so you can toggle visibility, adjust opacity, retry, or delete an individual result without discarding other cleanup work. A regular inpaint patch can be edited with [Mask Editing Mode](../sidebar/masks-panel.md#edit-a-patch).

## Generative-fill patches

A generative-fill patch stores content generated for a selected area and retains its prompt for regeneration. It can be shown or hidden, adjusted, edited, regenerated, or deleted independently. See [Generative Fill](../generative-fill/index.md) for creating and prompting fills, and [Mask Editing Mode](../sidebar/masks-panel.md#edit-a-patch) for editing the resulting patch.

## Cleanup raster

The cleanup raster is a full-page paint surface for manual touch-ups—for example, brush over a missed mark, then erase strokes that spill onto nearby artwork. Unlike generated patches, it is not edited through the patch-specific Mask Editing Mode. Select the Cleanup row in Masks, then paint on the page with Brush, Eraser, or Bucket. **Clear** removes its painted pixels while keeping the raster; **Delete** removes the raster itself.

For tool instructions, see [Mask tools](../tools/masks.md); for row controls and patch editing, see the [Masks panel guide](../sidebar/masks-panel.md). Cleanup data is retained in the editable [project file](../project-files/index.md); PSD combines visible cleanup content into a raster layer rather than preserving the masks separately.
