import type { BBox, InpaintMask, Page, TextDetection } from "../types";

export function sameBox(a: BBox, b: BBox): boolean {
  return a.x === b.x && a.y === b.y && a.w === b.w && a.h === b.h;
}

/** Match only one input box and one detection; duplicates cannot be disambiguated. */
export function sourceDetectionIds(source: BBox | undefined, boxes: BBox[], detections: Array<Pick<TextDetection, "id" | "bbox">>): string[] {
  if (!source || boxes.filter((box) => sameBox(box, source)).length !== 1) return [];
  const matches = detections.filter((d) => sameBox(d.bbox, source));
  return matches.length === 1 ? [matches[0].id] : [];
}

export function selectRelatedMask(page: Page, index: number | null): void {
  const detection = index === null ? undefined : page.textDetections[index];
  page._selectedMaskId = null;
  if (!detection) return;
  for (let i = page.inpaintMasks.length - 1; i >= 0; i--) {
    const mask = page.inpaintMasks[i];
    const ids = maskDetectionIds(mask, page.textDetections);
    if (ids.includes(detection.id)) {
      page._selectedMaskId = mask.id;
      return;
    }
  }
}

export function maskDetectionIds(mask: InpaintMask, detections: Array<Pick<TextDetection, "id" | "bbox">>): string[] {
  if (mask.detectionIds) return mask.detectionIds;
  if (mask.kind === "generative-fill" || !mask.sourceBox) return [];
  return sourceDetectionIds(mask.sourceBox, [mask.sourceBox], detections);
}
