import type { PageLayer } from "../../../../../types";
import { adjustedImageSource, imageCompositeOperation, imageFlips } from "../../../image-adjustments";
import { warpPerspective } from "../../text/perspective";
import { limitedPerspectiveScale } from "../../text/perspective-math";

export function drawForegroundImages(ctx: CanvasRenderingContext2D, layers: PageLayer[]): void {
  for (const layer of [...layers].reverse()) {
    if (layer.type !== "image" || !layer.visible) continue;
    const source: unknown = layer.imageCanvas;
    if (!(source instanceof HTMLCanvasElement) && !(source instanceof HTMLImageElement)) continue;
    const { x, y, w, h } = layer.bbox;
    const adjusted = adjustedImageSource(source, layer.imageAdjustments);
    const flips = imageFlips(layer);
    ctx.save();
    ctx.globalAlpha = layer.opacity ?? 1;
    ctx.globalCompositeOperation = imageCompositeOperation(layer.blendMode);
    ctx.translate(x, y);
    ctx.rotate((layer.typography?.rotation || 0) * Math.PI / 180);

    let warped: ReturnType<typeof warpPerspective> = null;
    if (layer.perspective) {
      const local = document.createElement("canvas");
      const scale = limitedPerspectiveScale(w, h, 1, 4096);
      local.width = Math.max(1, Math.floor(w * scale));
      local.height = Math.max(1, Math.floor(h * scale));
      const localCtx = local.getContext("2d");
      if (localCtx && scale) {
        localCtx.scale(local.width / w, local.height / h);
        localCtx.translate(flips.x ? w : 0, flips.y ? h : 0);
        localCtx.scale(flips.x ? -1 : 1, flips.y ? -1 : 1);
        localCtx.drawImage(adjusted, 0, 0, w, h);
        try {
          warped = warpPerspective(local, layer, 1);
        } catch {
          warped = null;
        }
      }
    }
    if (warped) {
      const xs = warped.bounds.map((point) => point.x);
      const ys = warped.bounds.map((point) => point.y);
      ctx.drawImage(warped.canvas, warped.x, warped.y, Math.max(...xs) - warped.x, Math.max(...ys) - warped.y);
    } else {
      ctx.translate(flips.x ? w : 0, flips.y ? h : 0);
      ctx.scale(flips.x ? -1 : 1, flips.y ? -1 : 1);
      ctx.drawImage(adjusted, 0, 0, w, h);
    }
    ctx.restore();
  }
}
