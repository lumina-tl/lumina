/** Bbox + rotation → PSD transform matrix + box bounds. */
import type { BBox } from "../../../types";

/** PSD transform: [scaleX, skewY, skewX, scaleY, translateX, translateY] */
export function bboxToTransform(
  bbox: BBox,
  offsetX = 0,
  offsetY = 0,
): number[] {
  const rad = ((bbox.rotation || 0) * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  // Lumina rotates the text group around its top-left corner.
  const tx = offsetX + bbox.x;
  const ty = offsetY + bbox.y;
  return [cos, sin, -sin, cos, tx, ty];
}

/** PSD box bounds: [left, top, right, bottom] relative to layer. */
export function bboxToBoxBounds(bbox: BBox): number[] {
  return [0, 0, bbox.w, bbox.h];
}
