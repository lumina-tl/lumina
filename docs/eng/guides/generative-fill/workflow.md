# Generate a fill

1. On the canvas, make a selection over the area where you want new content. Use Rectangle, Lasso, or Pen; combine selection shapes when needed.
2. In the [selection context bar](../tools/selection.md#selection-context-bar), choose **Generative Fill**. If the local model is not installed, Lumina opens its model settings. In Cloud mode, configure Cloudflare credentials first.
3. Enter a prompt describing the desired result, then choose **Generate**. The prompt panel is anchored near the selection; you can move it by dragging its header.
4. Wait for generation to finish and inspect the result on the page. Lumina clips the generated patch to the selected shape and adds it as a generative-fill mask.

The selection is cleared after a successful generation. To undo the result, use **Undo** or remove its mask from the Masks panel. To change or retry an existing result, select its generative-fill mask and use its regenerate action. See [Prompts and results](prompts-and-results.md) for guidance on descriptions and review.
