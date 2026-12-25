import type { Page } from "../../types";
export function isGenerativeFillLayer(layer: Page["layers"][number]): boolean {
  return layer.kind === "generative-fill";
}

import type { BBox } from "../../types";

function overlaps(a: BBox, b: BBox): boolean {
  return a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
}

export function shouldRenderDialogueText(page: Pick<Page, "inpaintMasks" | "layers">, detectionInpainted: boolean | undefined, detectionBbox: BBox | undefined): boolean {
  if (detectionInpainted) return true;
  if (!detectionBbox) return false;
  const visibleFillMask = page.inpaintMasks.some((mask) => mask.kind === "generative-fill" && mask.visible && (mask.opacity ?? 1) > 0 && overlaps(mask.bbox, detectionBbox));
  const visibleFillLayer = page.layers.some((layer) => (isGenerativeFillLayer(layer) || layer.id.startsWith("generative-fill-")) && layer.visible && (layer.opacity ?? 1) > 0 && overlaps(layer.bbox, detectionBbox));
  return visibleFillMask || visibleFillLayer;
}
