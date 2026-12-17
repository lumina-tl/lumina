/** Render a text layer cache using Lumina's canvas text renderer. */
import Konva from "konva";
import type { Layer } from "ag-psd";
import { canvas as canvasApi } from "../../canvas/index";
import { makeNode } from "../../canvas/tools/text/node-factory";
import type { PageLayer } from "../../../types";

export function renderTextLayerImageData(
  layer: PageLayer,
  text: string,
): NonNullable<Layer["imageData"]> {
  const width = Math.max(1, Math.ceil(layer.bbox.w));
  const height = Math.max(1, Math.ceil(layer.bbox.h));
  const host = document.createElement("div");
  host.style.cssText = `position:fixed;left:-10000px;top:0;width:${width}px;height:${height}px;overflow:hidden;`;
  document.body.appendChild(host);

  const originalScale = canvasApi.getScaleRatio;
  const originalOffset = canvasApi.getOffset;
  let stage: Konva.Stage | undefined;
  try {
    stage = new Konva.Stage({ container: host, width, height });
    const content = new Konva.Layer();
    stage.add(content);

    canvasApi.getScaleRatio = () => 1;
    canvasApi.getOffset = () => ({ x: -layer.bbox.x, y: -layer.bbox.y });
    content.add(
      makeNode(
        {
          ...layer,
          opacity: 1,
          typography: {
            ...layer.typography,
            strokeColor: null,
            strokeWidth: 0,
            gradientEnabled: false,
            outerGlowEnabled: false,
          },
        },
        text,
      ),
    );
    canvasApi.getScaleRatio = originalScale;
    canvasApi.getOffset = originalOffset;

    content.draw();
    const rendered = stage.toCanvas();
    const ctx = rendered.getContext("2d");
    if (!ctx) throw new Error("Canvas unavailable while rendering PSD text cache");
    const pixels = ctx.getImageData(0, 0, width, height);
    return {
      width,
      height,
      data: new Uint8Array(pixels.data),
    };
  } finally {
    canvasApi.getScaleRatio = originalScale;
    canvasApi.getOffset = originalOffset;
    stage?.destroy();
    host.remove();
  }
}
