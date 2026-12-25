import type { Page } from "../../types";
export function isGenerativeFillLayer(layer: Page["layers"][number]): boolean {
  return layer.kind === "generative-fill";
}

export function shouldRenderDialogueText(page: Pick<Page, "inpaintMasks" | "layers">): boolean {
  return page.inpaintMasks.length > 0 || page.layers.some((layer) => isGenerativeFillLayer(layer) || layer.id.startsWith("generative-fill-"));
}
