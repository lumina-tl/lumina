# Generate a fill

1. On the canvas, make a selection over the area where you want new content. Use Rectangle, Lasso, or Pen; combine selection shapes when needed.
2. In the [selection context bar](../tools/selection.md#selection-context-bar), choose **Generative Fill**. If the local model is not installed, Lumina opens its model settings. In Cloud mode, configure Cloudflare credentials first.
3. Enter a prompt describing the desired result, then choose **Generate**. The prompt panel is anchored near the selection; you can move it by dragging its header.
4. Wait for generation to finish and inspect the result on the page. Lumina clips each generated patch to its selected shape and adds it as an image layer.

The selection is cleared after a successful generation. Move, resize, reorder, hide, or delete the result through the canvas or Layers panel. Use **Undo** to undo generation. New image-layer results cannot be regenerated; make a new selection and generate again instead. Older generative-fill masks remain available in the Masks panel, including their regenerate action. See [Prompts and results](prompts-and-results.md).
