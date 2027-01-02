/** Shared mutable state + constants for the export window. */

import type { Page } from "../../types";
import type { ExportPayload } from "../../../shared/bridge";

/** Resolve optional crop in original-image pixels; reject invalid or empty bounds. */
export function exportBounds(page: Page): { x: number; y: number; w: number; h: number } {
  const crop = (page as Page & { crop?: { x: number; y: number; w: number; h: number } }).crop;
  if (!crop) return { x: 0, y: 0, w: page.naturalWidth, h: page.naturalHeight };
  if (![crop.x, crop.y, crop.w, crop.h].every(Number.isFinite) || crop.w <= 0 || crop.h <= 0) {
    throw new Error("Invalid page crop");
  }
  const x = Math.max(0, Math.floor(crop.x));
  const y = Math.max(0, Math.floor(crop.y));
  const right = Math.min(page.naturalWidth, Math.ceil(crop.x + crop.w));
  const bottom = Math.min(page.naturalHeight, Math.ceil(crop.y + crop.h));
  if (right <= x || bottom <= y) throw new Error("Invalid page crop");
  return { x, y, w: right - x, h: bottom - y };
}

export const ZOOM_MIN = 0.05;
export const ZOOM_MAX = 8;
export const ZOOM_STEP = 1.25;
export const WINDOW_KEY = "lumina:exportWindow";

export interface ExportState {
  order: Page[];
  folderName: string;
  imageFormat: ExportPayload["imageFormat"];
  container: ExportPayload["container"];
  quality: number;
  overlay: HTMLElement | null;
  list: HTMLElement | null;
  selIdx: number;
  dragIdx: number | null;
  previewHost: HTMLElement | null;
  previewCanvas: HTMLCanvasElement | null;
  previewCtx: CanvasRenderingContext2D | null;
  previewImg: HTMLCanvasElement | null;
  previewVersion: number;
  ro: ResizeObserver | null;
  zoom: number;
  panX: number;
  panY: number;
}

export const st: ExportState = {
  order: [],
  folderName: "",
  imageFormat: "png",
  container: "none",
  quality: 92,
  overlay: null,
  list: null,
  selIdx: 0,
  dragIdx: null,
  previewHost: null,
  previewCanvas: null,
  previewCtx: null,
  previewImg: null,
  previewVersion: 0,
  ro: null,
  zoom: 1,
  panX: 0,
  panY: 0,
};
