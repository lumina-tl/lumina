# Text tool

Use **Text** (`T`) to add independent free text to the active page. This is different from dialogue text created from OCR detections, which is managed through dialogue layers and retains source and translated content.

## Create and edit free text

1. Choose **Text** and click the page where the text should begin. Lumina creates a free-text layer with placeholder text and opens text editing.
2. Enter the text, then finish editing using the editor's confirmation control or by leaving the editor.
3. Select the text layer to move or transform it. Re-enter text editing to change its content.
4. Use the layer editor to set typography and styling. Character-level rich text supports multiple fonts and colors, weight, and italic styling.

New text is placed among existing objects by vertical center, then horizontal center when aligned. It appears above any objects it overlaps. Moving it later does not automatically reorder layers; use the Layers panel to adjust the order manually.

Drag a corner handle to scale the box and text together, including while editing. Drag a side handle to resize the box and reflow text without scaling its font. Holding Alt while dragging a side resizes from the center and still reflows text. The canvas previews reflow while dragging, except for perspective-transformed text.

Check the text on the canvas after changing size, style, or rotation, and before exporting. For font selection and formatting controls, see [Type inspector](../sidebar/type/index.md).

Dialogue text associated with OCR is not created with this tool; edit it through its dialogue layer. See [Text layers](../layers/text.md) for the distinction and [Keyboard shortcuts](../shortcuts/index.md) for defaults.