import type { LayoutResult } from "./layout";

const previews = new Map<string, LayoutResult>();

export function setLayoutPreview(layerId: string, result: LayoutResult | null): void {
  if (result) previews.set(layerId, result);
  else previews.delete(layerId);
}

export function getLayoutPreview(layerId: string): LayoutResult | null {
  return previews.get(layerId) ?? null;
}
