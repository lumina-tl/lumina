import type { Page } from "../../types";
export function isGenerativeFillLayer(layer: Page["layers"][number]): boolean {
  return layer.kind === "generative-fill";
}

import type { BBox } from "../../types";

function rectCoverage(a: BBox, b: BBox): number {
  const overlapW = Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x));
  const overlapH = Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y));
  return (overlapW * overlapH) / Math.max(1, b.w * b.h);
}

function polygonContains(points: Array<{ x: number; y: number }>, x: number, y: number): boolean {
  let inside = false;
  for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
    const a = points[i];
    const b = points[j];
    if ((a.y > y) !== (b.y > y) && x < ((b.x - a.x) * (y - a.y)) / (b.y - a.y) + a.x) inside = !inside;
  }
  return inside;
}

function shapeCoverage(shapes: NonNullable<Page["inpaintMasks"][number]["selectionShapes"]>, bbox: BBox): number {
  const samples = 20;
  let covered = 0;
  for (let row = 0; row < samples; row++) {
    for (let col = 0; col < samples; col++) {
      const x = bbox.x + ((col + 0.5) / samples) * bbox.w;
      const y = bbox.y + ((row + 0.5) / samples) * bbox.h;
      if (shapes.some((shape) => shape.kind === "rect"
        ? x >= shape.x && x <= shape.x + shape.w && y >= shape.y && y <= shape.y + shape.h
        : polygonContains(shape.points, x, y))) covered++;
    }
  }
  return covered / (samples * samples);
}

function coversMostBox(mask: { bbox: BBox; selectionShapes?: NonNullable<Page["inpaintMasks"][number]["selectionShapes"]> }, bbox: BBox): boolean {
  const bboxCoverage = rectCoverage(mask.bbox, bbox);
  if (bboxCoverage < 0.5) return false;
  return !mask.selectionShapes?.length || shapeCoverage(mask.selectionShapes, bbox) >= 0.5;
}

export function shouldRenderDialogueText(page: Pick<Page, "inpaintMasks" | "layers">, detectionInpainted: boolean | undefined, detectionBbox: BBox | undefined): boolean {
  if (detectionInpainted) return true;
  if (!detectionBbox) return false;
  const visibleMask = page.inpaintMasks.some((mask) => mask.kind === "inpaint" && mask.visible && (mask.opacity ?? 1) > 0 && coversMostBox(mask, detectionBbox));
  const visibleFillMask = page.inpaintMasks.some((mask) => mask.kind === "generative-fill" && mask.visible && (mask.opacity ?? 1) > 0 && coversMostBox(mask, detectionBbox));
  const visibleFillLayer = page.layers.some((layer) => (isGenerativeFillLayer(layer) || layer.id.startsWith("generative-fill-")) && layer.visible && (layer.opacity ?? 1) > 0 && coversMostBox(layer, detectionBbox));
  return visibleMask || visibleFillMask || visibleFillLayer;
}
