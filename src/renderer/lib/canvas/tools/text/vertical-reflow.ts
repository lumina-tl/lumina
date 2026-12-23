/**
 * Auto-expand vertical text boxes into natural horizontal bubble proportions
 * when translated to Latin/horizontal script.
 */
import type { Page, PageLayer, BBox } from "../../../../types";
import { measureLineWidth, wordWrap, CJK_RE } from "./font-fit";

/** Returns true if the bounding box has a vertical aspect ratio (height >= 1.75 * width). */
export function isVerticalBox(bbox: BBox): boolean {
  if (!bbox || bbox.w <= 0 || bbox.h <= 0) return false;
  return bbox.h / bbox.w >= 1.75;
}

/** Check if text is horizontal (Latin/western text, not unbroken CJK). */
export function isHorizontalText(text: string): boolean {
  const clean = text.trim();
  if (!clean) return false;
  // If it contains spaces, it's horizontal words
  if (/\s/.test(clean)) return true;
  // If no spaces, check if it's NOT CJK
  return !CJK_RE.test(clean);
}

/**
 * Reflow a vertical text box into a balanced horizontal box around its center.
 * Returns true if the layer bbox was modified.
 */
export function reflowVerticalLayerBbox(
  layer: PageLayer,
  page: Page,
): boolean {
  const text = (layer.translation || "").trim();
  if (!text) return false;
  if (!isVerticalBox(layer.bbox)) return false;
  if (!isHorizontalText(text)) return false;

  const typo = layer.typography;
  const pw = page.naturalWidth;
  const ph = page.naturalHeight;

  // 1. Target font size scaled mildly with page height
  const targetFontSize = Math.max(
    13,
    Math.min(24, Math.round(ph / 85)),
  );

  // 2. Minimum width to ensure longest word fits without splitting
  const words = text.split(/\s+/).filter(Boolean);
  let maxWordW = 0;
  for (const w of words) {
    const ww = measureLineWidth(w, targetFontSize, typo);
    if (ww > maxWordW) maxWordW = ww;
  }
  const minWForLongestWord = Math.ceil(maxWordW / 0.85);

  // 3. Ideal width based on character count and natural bubble proportions
  const chars = text.replace(/[\s\n]/g, "").length;
  const avgCharW = targetFontSize * 0.55;
  const lineH = targetFontSize * 1.25;
  const estArea = chars * avgCharW * lineH;
  // Target aspect ratio H/W ~ 1.15; with 80% usage ratio inside box:
  const estIdealW = Math.ceil(Math.sqrt(estArea / 1.15) / 0.8);

  // Proportional width based on original column height (manga bubble width ~ 72% height)
  const propW = Math.round(layer.bbox.h * 0.72);

  let targetW = Math.max(minWForLongestWord, estIdealW, propW);

  // Floor and ceiling bounds for safety
  const minSensibleW = layer.bbox.w;
  const maxSensibleW = Math.min(pw * 0.5, Math.max(280, layer.bbox.h * 1.2));
  targetW = Math.max(minSensibleW, Math.min(maxSensibleW, targetW));

  // Keep the expanded box centered on the detection when near a page edge.
  const margin = 8;
  const cx = layer.bbox.x + layer.bbox.w / 2;
  const cy = layer.bbox.y + layer.bbox.h / 2;
  const centeredWidth = 2 * Math.min(cx - margin, pw - margin - cx);
  targetW = Math.min(targetW, Math.max(1, centeredWidth));

  // 4. Height check: how many lines will this width wrap into?
  const wrapped = wordWrap(text, targetFontSize, typo, targetW * 0.85);
  const neededH = Math.ceil((wrapped.length * lineH) / 0.8);
  let targetH = Math.max(Math.round(layer.bbox.h * 0.8), neededH);
  targetH = Math.min(ph * 0.6, targetH);

  // 5. Expand symmetrically around the original center point
  let newX = Math.round(cx - targetW / 2);
  let newY = Math.round(cy - targetH / 2);

  // 6. Clamp to canvas boundaries
  if (newX < margin) {
    newX = margin;
  }
  if (newX + targetW > pw - margin) {
    newX = Math.max(margin, pw - margin - targetW);
    if (newX + targetW > pw - margin) {
      targetW = Math.max(minWForLongestWord, pw - margin - newX);
    }
  }

  if (newY < margin) {
    newY = margin;
  }
  if (newY + targetH > ph - margin) {
    newY = Math.max(margin, ph - margin - targetH);
    if (newY + targetH > ph - margin) {
      targetH = Math.max(40, ph - margin - newY);
    }
  }

  // 7. Collision guard with neighbor layers (if any)
  for (const other of page.layers) {
    if (other.id === layer.id || !other.visible) continue;
    const vOverlap =
      newY < other.bbox.y + other.bbox.h &&
      newY + targetH > other.bbox.y;
    if (!vOverlap) continue;

    const neighborRight = other.bbox.x + other.bbox.w;
    let availableHalfWidth = Infinity;
    if (neighborRight <= cx) availableHalfWidth = cx - neighborRight - margin;
    else if (other.bbox.x >= cx) availableHalfWidth = other.bbox.x - margin - cx;
    if (availableHalfWidth > 0 && targetW > 2 * availableHalfWidth) {
      targetW = 2 * availableHalfWidth;
      newX = Math.round(cx - targetW / 2);
    }
  }

  if (
    Math.round(newX) === layer.bbox.x &&
    Math.round(newY) === layer.bbox.y &&
    Math.round(targetW) === layer.bbox.w &&
    Math.round(targetH) === layer.bbox.h
  ) {
    return false;
  }

  layer.bbox.x = Math.round(newX);
  layer.bbox.y = Math.round(newY);
  layer.bbox.w = Math.round(targetW);
  layer.bbox.h = Math.round(targetH);

  // Re-arm auto-fit so font-fit recalculates ideal font size for the new box
  layer.typography.fontSize = null;
  layer.autoFit = true;

  return true;
}
