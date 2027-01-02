import type { BBox, Page } from "../../types";

export function pipelineCrop(page: Page): BBox {
  if (!page.crop) return { x: 0, y: 0, w: page.naturalWidth, h: page.naturalHeight };
  const { x, y, w, h } = page.crop;
  if (![x, y, w, h].every(Number.isFinite) || w <= 0 || h <= 0) throw new Error("Invalid page crop");
  const left = Math.max(0, Math.floor(x));
  const top = Math.max(0, Math.floor(y));
  const right = Math.min(page.naturalWidth, Math.ceil(x + w));
  const bottom = Math.min(page.naturalHeight, Math.ceil(y + h));
  if (right <= left || bottom <= top) throw new Error("Invalid page crop");
  return { x: left, y: top, w: right - left, h: bottom - top };
}

export function invalidateCropPipeline(page: Page): void {
  page._pipelineDetectionDone = false;
  page._pipelineOcrDone = false;
  page._pipelineTranslationDone = false;
  page._pipelineInpaintDone = false;
  page._cleanOnlyDetectionDone = false;
  page._cleanOnlyProcessed = false;
}

export function intersectCrop(page: Page, box: BBox): BBox | null {
  const crop = pipelineCrop(page);
  const x = Math.max(crop.x, box.x);
  const y = Math.max(crop.y, box.y);
  const right = Math.min(crop.x + crop.w, box.x + box.w);
  const bottom = Math.min(crop.y + crop.h, box.y + box.h);
  return right > x && bottom > y ? { x, y, w: right - x, h: bottom - y } : null;
}
