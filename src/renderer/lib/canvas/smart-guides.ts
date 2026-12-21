import Konva from "konva";
import { canvas } from "./index";
import type { Page } from "../../types";
import { imgToStage } from "./tools/text/shared";

export type Rect = { x: number; y: number; w: number; h: number };
export const SMART_GUIDE_THRESHOLD = 6;

export type SnapCandidate = Rect & { fullPage?: boolean };
export type SnapResult = {
  dx: number; dy: number; guideX: number | null; guideY: number | null;
  spanX: { y1: number; y2: number } | null;
  spanY: { x1: number; x2: number } | null;
};

export function findSnap(movingRects: Rect[], candidateRects: SnapCandidate[], threshold: number): SnapResult {
  const empty: SnapResult = { dx: 0, dy: 0, guideX: null, guideY: null, spanX: null, spanY: null };
  if (!movingRects.length || !candidateRects.length) return empty;
  const left = Math.min(...movingRects.map((r) => r.x));
  const top = Math.min(...movingRects.map((r) => r.y));
  const right = Math.max(...movingRects.map((r) => r.x + r.w));
  const bottom = Math.max(...movingRects.map((r) => r.y + r.h));
  const movingX = [left, (left + right) / 2, right];
  const movingY = [top, (top + bottom) / 2, bottom];
  let bestX = { diff: threshold + Number.EPSILON, target: null as number | null, rect: null as SnapCandidate | null };
  let bestY = { diff: threshold + Number.EPSILON, target: null as number | null, rect: null as SnapCandidate | null };
  for (const rect of candidateRects) for (const a of movingX) for (const b of [rect.x, rect.x + rect.w / 2, rect.x + rect.w]) {
    const diff = b - a;
    if (Math.abs(diff) <= threshold && Math.abs(diff) < Math.abs(bestX.diff)) bestX = { diff, target: b, rect };
  }
  for (const rect of candidateRects) for (const a of movingY) for (const b of [rect.y, rect.y + rect.h / 2, rect.y + rect.h]) {
    const diff = b - a;
    if (Math.abs(diff) <= threshold && Math.abs(diff) < Math.abs(bestY.diff)) bestY = { diff, target: b, rect };
  }
  const xSpanRect = bestX.rect?.fullPage ? null : bestX.rect;
  const ySpanRect = bestY.rect?.fullPage ? null : bestY.rect;
  return {
    dx: bestX.target === null ? 0 : bestX.diff, dy: bestY.target === null ? 0 : bestY.diff,
    guideX: bestX.target, guideY: bestY.target,
    spanX: bestX.target === null ? null : { y1: Math.min(top, xSpanRect?.y ?? top), y2: Math.max(bottom, xSpanRect ? xSpanRect.y + xSpanRect.h : bottom) },
    spanY: bestY.target === null ? null : { x1: Math.min(left, ySpanRect?.x ?? left), x2: Math.max(right, ySpanRect ? ySpanRect.x + ySpanRect.w : right) },
  };
}

function linkedDetectionIndex(
  page: Page,
  layer: Page["layers"][number],
): number | null {
  if (layer.type !== "text-dialogue") return null;
  if (layer.detectionId) {
    const idx = page.textDetections.findIndex((det) => det.id === layer.detectionId);
    return idx >= 0 ? idx : null;
  }
  const dialogues = page.layers.filter((item) => item.type === "text-dialogue");
  const legacyIdx = dialogues.indexOf(layer);
  return legacyIdx >= 0 && legacyIdx < page.textDetections.length ? legacyIdx : null;
}

function isRenderedLayer(page: Page, layer: Page["layers"][number]): boolean {
  if (!layer.visible) return false;
  if (layer.type === "image" || layer.type === "shape") return true;
  if (layer.type === "text-dialogue") {
    const detIdx = linkedDetectionIndex(page, layer);
    const detection = detIdx === null ? null : page.textDetections[detIdx];
    if (!detection?.inpainted) return false;
  } else if (layer.type !== "text-free") {
    return false;
  }
  return Boolean(layer.translation || layer.source);
}

export function collectCandidates(
  page: Page | null,
  exclusions: { layerIds?: Set<string>; detectionIndices?: Set<number> } = {},
): SnapCandidate[] {
  if (!page) return [];
  const excludedLayerIds = new Set(exclusions.layerIds);
  const excludedDetectionIndices = new Set(exclusions.detectionIndices);

  for (const layer of page.layers) {
    const detIdx = linkedDetectionIndex(page, layer);
    if (detIdx === null) continue;
    if (excludedLayerIds.has(layer.id)) excludedDetectionIndices.add(detIdx);
    else if (excludedDetectionIndices.has(detIdx)) excludedLayerIds.add(layer.id);
  }

  const rects: SnapCandidate[] = page.layers
    .filter((layer) => !excludedLayerIds.has(layer.id) && isRenderedLayer(page, layer))
    .map((layer) => layer.bbox);
  if (page.showDetBoxes !== false) {
    page.textDetections.forEach((detection, index) => {
      if (detection.visible !== false && !excludedDetectionIndices.has(index)) {
        rects.push(detection.bbox);
      }
    });
  }
  rects.push({ x: 0, y: 0, w: page.naturalWidth, h: page.naturalHeight, fullPage: true });
  return rects.filter((rect) => [rect.x, rect.y, rect.w, rect.h].every(Number.isFinite));
}

let guideXLine: Konva.Line | null = null;
let guideYLine: Konva.Line | null = null;
export function showSmartGuides(snap: SnapResult): void {
  const layer = canvas.getLayer();
  if (!layer) return;
  const addLine = (line: Konva.Line | null, points: number[]) => {
    if (!line) line = new Konva.Line({ name: "smart-guide", stroke: "#0d99ff", strokeWidth: 2, strokeScaleEnabled: false, listening: false, perfectDrawEnabled: false, lineCap: "round", points });
    line.points(points);
    if (line.getLayer() !== layer) layer.add(line);
    line.moveToTop();
    return line;
  };
  if (snap.guideX !== null && snap.spanX) {
    const p1 = imgToStage(snap.guideX, snap.spanX.y1);
    const p2 = imgToStage(snap.guideX, snap.spanX.y2);
    guideXLine = addLine(guideXLine, [p1.x, p1.y, p2.x, p2.y]);
  } else { guideXLine?.destroy(); guideXLine = null; }
  if (snap.guideY !== null && snap.spanY) {
    const p1 = imgToStage(snap.spanY.x1, snap.guideY);
    const p2 = imgToStage(snap.spanY.x2, snap.guideY);
    guideYLine = addLine(guideYLine, [p1.x, p1.y, p2.x, p2.y]);
  } else { guideYLine?.destroy(); guideYLine = null; }
  layer.batchDraw();
}
export function hideSmartGuides(): void {
  guideXLine?.destroy(); guideYLine?.destroy();
  guideXLine = null; guideYLine = null;
  canvas.getLayer()?.batchDraw();
}
