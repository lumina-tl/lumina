import type { Page } from "../../types";
import * as i18n from "../i18n";

export function shouldRenderDialogueText(page: Pick<Page, "inpaintMasks" | "layers">): boolean {
  return page.inpaintMasks.length > 0 || page.layers.some((layer) => layer.type === "image" && layer.name === i18n.t("generativeFill.layerName"));
}
