import type { Page } from "../../types";
export function isGenerativeFillLayer(layer: Page["layers"][number]): boolean {
  return layer.kind === "generative-fill";
}

export function shouldRenderDialogueText(page: Pick<Page, "inpaintMasks" | "layers">, detectionInpainted?: boolean): boolean {
  const pageHasFill = page.inpaintMasks.some((mask) => mask.kind === "generative-fill") || page.layers.some((layer) => isGenerativeFillLayer(layer) || layer.id.startsWith("generative-fill-"));
  if (pageHasFill) return true;
  if (detectionInpainted !== undefined) return detectionInpainted;
  return page.inpaintMasks.length > 0;
}
