/** Stage & render — composite: bg image → inpaint patches → text layers. */
import Konva from "konva";
import { history } from "../history";
import { invalidateCropPipeline } from "../pipeline/crop-geometry";
import { hideCropBar, positionCropBar, showCropBar } from "./tools/crop-bar";
import type { Page } from "../../types";
import type { PageCrop } from "../../../shared/bridge";
import { cropPointerToImage, resizeCrop } from "./page-order";
import { state } from "../state";
import { invalidateAdjustedSource } from "./image-adjustments";
import {
  canvas,
  notifyStageCreated,
  resetDeselectBinding,
} from "./index";
import { bindPanWhenStageReady, isSpacePressed, resetPanBinding } from "./viewport";
import { renderLayerTextNodes } from "./tools/text";
import { renderPerspectiveEditor } from "./tools/text/perspective-editor";
import { addDetGroupToLayer } from "./detection/groups";
import { groupRegistry } from "./detection/group-registry";
import {
  bindStageInteractions as bindSelectStage,
  resetStageBinding as resetSelectStage,
} from "./tools/select/interactions";
import {
  bindStageInteractions as bindTextStage,
  resetStageBinding as resetTextStage,
} from "./tools/text/interactions";
import {
  resetStageBinding as resetPaintStage,
  bindPaintTool,
} from "./tools/paint/index";
import { bindPenStage, resetPenStage } from "./tools/pen";
import { applyTextSelection } from "./detection/selection";
import { bindRubberband, resetRubberbandBinding } from "./rubberband";
import {
  bindRotateZone,
  resetRotateZoneBinding,
} from "./tools/text/rotate-zone";
import {
  renderMaskEditOverlay,
  hideMaskEditBar,
} from "./tools/paint/mask-edit";
let _stage: Konva.Stage | null = null;
let _layer: Konva.Layer | null = null;
let _background: Konva.Rect | null = null;
let cropPage: Page | null = null;
let cropDraft: PageCrop | null = null;
let stopCropDrag: (() => void) | null = null;
export function visiblePageBounds(page: Page): PageCrop { return cropBounds(page); }
export function isCropEditing(): boolean { return cropPage !== null; }

function closeCrop(): void {
  stopCropDrag?.();
  cropPage = null;
  cropDraft = null;
  hideCropBar();
}

function cropBounds(page: Page): PageCrop {
  return cropPage === page ? { x: 0, y: 0, w: page.naturalWidth, h: page.naturalHeight } :
    page.crop ?? { x: 0, y: 0, w: page.naturalWidth, h: page.naturalHeight };
}

function startCrop(page: Page): void {
  if (state.isRunning || state.isTranslating) return;
  cropPage = page;
  cropDraft = { ...(page.crop ?? { x: 0, y: 0, w: page.naturalWidth, h: page.naturalHeight }) };
  showCropBar(finishCrop);
  canvas.render();
}

function finishCrop(apply: boolean): void {
  if (apply && cropPage && cropDraft && state.getActivePage() === cropPage && !state.isRunning && !state.isTranslating) {
    history.snapshot({ dirty: false });
    const oldCrop = cropPage.crop ?? { x: 0, y: 0, w: cropPage.naturalWidth, h: cropPage.naturalHeight };
    cropPage.crop = { ...cropDraft };
    if (oldCrop.x !== cropDraft.x || oldCrop.y !== cropDraft.y || oldCrop.w !== cropDraft.w || oldCrop.h !== cropDraft.h) {
      invalidateCropPipeline(cropPage);
    }
    history.snapshot();
  }
  closeCrop();
  canvas.render();
}

function renderCropOverlay(layer: Konva.Layer, page: Page, sr: number, off: { x: number; y: number }): void {
  if (!cropDraft || cropPage !== page) return;
  const shades = Array.from({ length: 4 }, () => new Konva.Rect({ fill: "rgba(0,0,0,0.6)", listening: false }));
  shades.forEach((shade) => layer.add(shade));
  const outline = new Konva.Rect({ stroke: "white", strokeWidth: 1, listening: false });
  layer.add(outline);
  const handles: { node: Konva.Rect; hx: number; hy: number }[] = [];
  const update = () => {
    if (!cropDraft) return;
    const { x: rx, y: ry, w: rw, h: rh } = cropDraft;
    const x = off.x + rx * sr, y = off.y + ry * sr, w = rw * sr, h = rh * sr;
    shades[0].setAttrs({ x: off.x, y: off.y, width: page.naturalWidth * sr, height: y - off.y });
    shades[1].setAttrs({ x: off.x, y: y + h, width: page.naturalWidth * sr, height: off.y + page.naturalHeight * sr - y - h });
    shades[2].setAttrs({ x: off.x, y, width: x - off.x, height: h });
    shades[3].setAttrs({ x: x + w, y, width: off.x + page.naturalWidth * sr - x - w, height: h });
    outline.setAttrs({ x, y, width: w, height: h });
    positionCropBar(x, y, w, h);
    handles.forEach(({ node, hx, hy }) => node.position({ x: x + (hx + 1) * w / 2, y: y + (hy + 1) * h / 2 }));
    layer.batchDraw();
  };
  for (const [hx, hy] of [[-1,-1],[0,-1],[1,-1],[-1,0],[1,0],[-1,1],[0,1],[1,1]]) {
    const node = new Konva.Rect({ width: 10, height: 10, offsetX: 5, offsetY: 5, fill: "white", stroke: "#333" });
    node.on("mousedown touchstart", (event) => {
      if (isSpacePressed() || (event.evt instanceof MouseEvent && event.evt.button !== 0)) return;
      event.cancelBubble = true;
      event.evt.preventDefault();
      const stage = node.getStage();
      if (!stage) return;
      const startPointer = stage.getPointerPosition();
      if (!startPointer) return;
      const grabOffset = { x: startPointer.x - node.x(), y: startPointer.y - node.y() };
      stopCropDrag?.();
      const move = (e: MouseEvent | TouchEvent) => {
        if (!cropDraft || cropPage !== page) return;
        if (e.cancelable) e.preventDefault();
        stage.setPointersPositions(e);
        const pointer = stage.getPointerPosition();
        if (!pointer) return;
        const imagePoint = cropPointerToImage({ x: pointer.x - grabOffset.x, y: pointer.y - grabOffset.y }, canvas.getOffset(), canvas.getScaleRatio());
        cropDraft = resizeCrop(cropDraft, page.naturalWidth, page.naturalHeight, hx, hy, imagePoint.x, imagePoint.y);
        canvas.scheduleRender();
      };
      const end = () => {
        window.removeEventListener("mousemove", move);
        window.removeEventListener("touchmove", move);
        window.removeEventListener("mouseup", end);
        window.removeEventListener("touchend", end);
        window.removeEventListener("touchcancel", end);
        window.removeEventListener("blur", end);
        if (stopCropDrag === end) stopCropDrag = null;
      };
      stopCropDrag = end;
      window.addEventListener("mousemove", move);
      window.addEventListener("touchmove", move, { passive: false });
      window.addEventListener("mouseup", end);
      window.addEventListener("touchend", end);
      window.addEventListener("touchcancel", end);
      window.addEventListener("blur", end);
    });
    handles.push({ node, hx, hy });
    layer.add(node);
  }
  update();
}

document.addEventListener("keydown", (event) => {
  if (!cropPage || (event.key !== "Enter" && event.key !== "Escape")) return;
  if (event.key === "Enter" && event.target instanceof HTMLElement && event.target.closest("button, input, textarea, select, [contenteditable='true']")) return;
  event.preventDefault();
  event.stopImmediatePropagation();
  finishCrop(event.key === "Enter");
}, true);

export const TEXT_COLOR = "#00ff88";
export const BUBBLE_COLOR = "#00bfff";

/** rAF-coalesced full render — see scheduleRender(). */
let _renderQueued = false;
/** Source bitmaps that changed since the last static composite. */
const _dirtySources = new Set<unknown>();

export function markSourcesDirty(sources: Iterable<unknown>): void {
  for (const source of sources) {
    _dirtySources.add(source);
    if (source instanceof HTMLCanvasElement || source instanceof HTMLImageElement) invalidateAdjustedSource(source);
  }
}

/** Destroy the Konva stage and null all references so a fresh one is created on next render. */
export function destroyStage(): void {
  closeCrop();
  _stage?.destroy();
  _stage = null;
  _layer = null;
  _background = null;
  state._compositeCache = null;
  resetPanBinding();
  resetDeselectBinding();
  // Tool listeners were on the destroyed stage — allow re-bind on next create.
  resetSelectStage();
  resetTextStage();
  resetPenStage();
  resetPaintStage();
  resetRubberbandBinding();
  resetRotateZoneBinding();
}

export function scheduleRender(): void {
  if (_renderQueued) return;
  _renderQueued = true;
  requestAnimationFrame(() => {
    _renderQueued = false;
    canvas.render();
  });
}

/** Get/create the Konva stage */
function _getOrCreateStage(): Konva.Stage | null {
  const container = document.getElementById("canvas-container");
  if (!container) return null;
  const w = container.clientWidth;
  const h = container.clientHeight;
  if (w === 0 || h === 0) return null;

  if (_stage) {
    _stage.setSize({ width: w, height: h });
    return _stage;
  }

  _stage = new Konva.Stage({
    container: "canvas-container",
    width: w,
    height: h,
  });
  const backgroundLayer = new Konva.Layer({ listening: false });
  _background = new Konva.Rect({ fill: "#000" });
  backgroundLayer.add(_background);
  _stage.add(backgroundLayer);
  _layer = new Konva.Layer();
  _stage.add(_layer);
  _stage.on("click.crop tap.crop", () => {
    const page = state.getActivePage();
    const pos = _stage?.getPointerPosition();
    if (state.activeTool !== "crop" || cropPage || !page || !pos) return;
    const off = _getOffset(), sr = _getScaleRatio(), bounds = cropBounds(page);
    const x = (pos.x - off.x) / sr, y = (pos.y - off.y) / sr;
    if (x >= bounds.x && x <= bounds.x + bounds.w && y >= bounds.y && y <= bounds.y + bounds.h) startCrop(page);
  });
  notifyStageCreated(_stage);

  return _stage;
}

/** Base scale ratio to fit image in container, capped at 1x */
function _getBaseScaleRatio(): number {
  const container = document.getElementById("canvas-container");
  const page = state.getActivePage();
  if (!container || !page) return 1;
  const bounds = cropBounds(page);
  return Math.min(
    container.clientWidth / bounds.w,
    container.clientHeight / bounds.h,
    1,
  );
}

/** Effective scale ratio = fit ratio × zoom level */
function _getScaleRatio(): number {
  return _getBaseScaleRatio() * (state._zoomLevel || 1);
}

/** Bake bg + inpaint + cleanup into one 1:1 offscreen canvas. */
function _bakeComposite(
  page: ReturnType<typeof state.getActivePage>,
): { canvas: HTMLCanvasElement; ds: number } | null {
  const img = page?.image;
  if (!page || !img) return null;
  const hasRaster =
    (page.inpaintMasks || []).some((m) => m.visible && m.image) ||
    (page.cleanupMask?.visible && !!page.cleanupMask.cleanupCanvas);
  if (!hasRaster) return null; // clean page — caller draws page.image directly
  const cw = Math.max(1, page.naturalWidth);
  const ch = Math.max(1, page.naturalHeight);
  const c = document.createElement("canvas");
  c.width = cw;
  c.height = ch;
  const ctx = c.getContext("2d")!;
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";
  if (page.backgroundVisible !== false) ctx.drawImage(img, 0, 0, cw, ch);
  for (const m of page.inpaintMasks || []) {
    if (!m.visible || !m.image) continue;
    const imageWidth =
      "naturalWidth" in m.image ? m.image.naturalWidth : m.image.width;
    const imageHeight =
      "naturalHeight" in m.image ? m.image.naturalHeight : m.image.height;
    ctx.globalAlpha = m.opacity;
    ctx.drawImage(
      m.image,
      0,
      0,
      imageWidth || m.image.width,
      imageHeight || m.image.height,
      Math.round(m.bbox.x),
      Math.round(m.bbox.y),
      Math.round(m.bbox.w),
      Math.round(m.bbox.h),
    );
    ctx.globalAlpha = 1;
  }
  const cc = page.cleanupMask?.cleanupCanvas;
  if (page.cleanupMask?.visible && cc) {
    ctx.globalAlpha = page.cleanupMask.opacity;
    ctx.drawImage(cc, 0, 0, cw, ch);
    ctx.globalAlpha = 1;
  }
  return { canvas: c, ds: 1 };
}

/** Get active composite canvas or page.image (native 1:1 raster). */
export function getPageRasterSource(
  page: ReturnType<typeof state.getActivePage>,
): CanvasImageSource | null {
  if (!page) return null;
  const baked = _bakeComposite(page);
  if (baked) return baked.canvas;
  return page.backgroundVisible === false ? null : page.image;
}

/** Blit a cleanup region into the baked composite (brush drag fast-path). */
export function blitCleanupIntoComposite(
  page: ReturnType<typeof state.getActivePage>,
  rect: { x: number; y: number; w: number; h: number },
): void {
  const cache = state._compositeCache;
  const cc = page?.cleanupMask?.cleanupCanvas;
  if (!page || !cache || !cc || !page.cleanupMask?.visible) return;
  const x = Math.max(0, Math.floor(rect.x));
  const y = Math.max(0, Math.floor(rect.y));
  const w = Math.min(page.naturalWidth - x, Math.ceil(rect.w));
  const h = Math.min(page.naturalHeight - y, Math.ceil(rect.h));
  if (w <= 0 || h <= 0) return;
  const ctx = cache.canvas.getContext("2d")!;
  ctx.globalAlpha = page.cleanupMask.opacity;
  ctx.drawImage(cc, x, y, w, h, x, y, w, h);
  ctx.globalAlpha = 1;
}

/** Re-composite a dirty region of the baked composite (bg + inpaint + cleanup). */
function _recompositeRegion(
  page: ReturnType<typeof state.getActivePage>,
  rect: { x: number; y: number; w: number; h: number },
): void {
  const cache = state._compositeCache;
  const img = page?.image;
  if (!page || !cache || !img) return;
  const x = Math.max(0, Math.floor(rect.x));
  const y = Math.max(0, Math.floor(rect.y));
  const w = Math.min(page.naturalWidth - x, Math.ceil(rect.w));
  const h = Math.min(page.naturalHeight - y, Math.ceil(rect.h));
  if (w <= 0 || h <= 0) return;
  const ctx = cache.canvas.getContext("2d")!;
  ctx.save();
  ctx.beginPath();
  ctx.rect(x, y, w, h);
  ctx.clip();
  // 1. background image
  if (page.backgroundVisible !== false)
    ctx.drawImage(img, 0, 0, page.naturalWidth, page.naturalHeight);
  else ctx.clearRect(x, y, w, h);
  // 2. inpaint masks
  for (const m of page.inpaintMasks || []) {
    if (!m.visible || !m.image) continue;
    const imageWidth =
      "naturalWidth" in m.image ? m.image.naturalWidth : m.image.width;
    const imageHeight =
      "naturalHeight" in m.image ? m.image.naturalHeight : m.image.height;
    ctx.globalAlpha = m.opacity;
    ctx.drawImage(
      m.image,
      0,
      0,
      imageWidth || m.image.width,
      imageHeight || m.image.height,
      Math.round(m.bbox.x),
      Math.round(m.bbox.y),
      Math.round(m.bbox.w),
      Math.round(m.bbox.h),
    );
    ctx.globalAlpha = 1;
  }
  // 3. cleanup overlay
  const cc = page.cleanupMask?.cleanupCanvas;
  if (page.cleanupMask?.visible && cc) {
    ctx.globalAlpha = page.cleanupMask.opacity;
    ctx.drawImage(cc, 0, 0, page.naturalWidth, page.naturalHeight);
    ctx.globalAlpha = 1;
  }
  ctx.restore();
}

/** Re-composite a cleanup region (eraser drag fast-path). */
export function recompositeCleanupRegion(
  page: ReturnType<typeof state.getActivePage>,
  rect: { x: number; y: number; w: number; h: number },
): void {
  if (!page?.cleanupMask?.cleanupCanvas || !page.cleanupMask.visible) return;
  _recompositeRegion(page, rect);
}

/** Re-composite an inpaint mask region (mask edit drag fast-path). */
export function recompositeInpaintRegion(
  page: ReturnType<typeof state.getActivePage>,
  rect: { x: number; y: number; w: number; h: number },
): void {
  _recompositeRegion(page, rect);
}

/** Destroy main-layer children (prevent Konva node leaks). */
function _destroyLayerChildren(): void {
  if (!_layer) return;
  for (const kid of _layer.getChildren()) kid.destroy();
}

/** Offset to center image in container, plus pan */
function _getOffset(): { x: number; y: number } {
  const container = document.getElementById("canvas-container");
  const page = state.getActivePage();
  if (!container || !page) return { x: 0, y: 0 };
  const sr = _getScaleRatio();
  const bounds = cropBounds(page);
  return {
    x: (container.clientWidth - bounds.w * sr) / 2 - bounds.x * sr + (state._panX || 0),
    y: (container.clientHeight - bounds.h * sr) / 2 - bounds.y * sr + (state._panY || 0),
  };
}

/** The main render — draws background + detection overlays */
function _render(): void {
  const container = document.getElementById("canvas-container");
  if (!container) return;

  const page = state.getActivePage();
  if (cropPage && (cropPage !== page || state.activeTool !== "crop")) closeCrop();
  const w = container.clientWidth;
  const h = container.clientHeight;
  if (w === 0 || h === 0) return;

  // Clear old groups before rebuilding
  if (canvas._clearGroups) canvas._clearGroups();

  _getOrCreateStage();
  if (!_stage || !_layer) return;

  // Wire deselect click + pan handlers once after stage exists
  if (canvas._initDeselectClick) canvas._initDeselectClick();
  bindPanWhenStageReady();
  bindSelectStage();
  bindTextStage();
  bindPenStage();
  bindPaintTool();
  bindRubberband();
  bindRotateZone();

  _stage.setSize({ width: w, height: h });
  _destroyLayerChildren();
  _layer.clip({ x: 0, y: 0, width: w, height: h });

  _background?.size({ width: w, height: h });
  _background?.getLayer()?.batchDraw();

  if (!page || !page.image) {
    hideMaskEditBar();
    _layer.draw();
    return;
  }

  const sr = _getScaleRatio();
  const off = _getOffset();
  const bounds = cropBounds(page);
  _layer.clip({ x: off.x + bounds.x * sr, y: off.y + bounds.y * sr, width: bounds.w * sr, height: bounds.h * sr });

  // Static composite — background page + inpaint patches + cleanup baked ONCE
  // per page at NATIVE resolution. Clean pages (no masks, no cleanup) skip the
  // bake and draw the raw full-res image — identical quality to pre-refactor.
  // Zoom/pan never re-bakes: every frame is one drawImage at the current
  // scale instead of one per patch. Brush strokes blit incrementally into the
  // baked canvas (blitCleanupIntoComposite) instead of re-baking.
  const cur = state._compositeCache;
  const hasRaster =
    (page.inpaintMasks || []).some((m) => m.visible && m.image) ||
    (page.cleanupMask?.visible && !!page.cleanupMask.cleanupCanvas);
  const needBake =
    !state.beforePreview &&
    hasRaster &&
    (!cur ||
      cur.pageId !== page.fileName ||
      cur.bgVisible !== (page.backgroundVisible ?? true) ||
      _dirtySources.size > 0);
  let comp: CanvasImageSource | null = null;
  if (state.beforePreview) {
    comp = page.image;
  } else if (needBake) {
    const baked = _bakeComposite(page);
    if (baked) {
      comp = baked.canvas;
      state._compositeCache = {
        pageId: page.fileName,
        ds: baked.ds,
        bgVisible: page.backgroundVisible ?? true,
        canvas: baked.canvas,
      };
    }
    _dirtySources.clear();
  } else if (hasRaster && cur) {
    comp = cur.canvas;
  } else {
    // Clean page — draw the raw image directly (native quality).
    comp = page.image;
  }

  if (comp) {
    _layer.add(
      new Konva.Image({
        name: "bg",
        image: comp,
        x: off.x,
        y: off.y,
        width: page.naturalWidth * sr,
        height: page.naturalHeight * sr,
        listening: false,
      }),
    );
  }

  if (state.beforePreview) {
    hideMaskEditBar();
    const tr = canvas._getTextTransformer();
    if (tr) tr.nodes([]);
    canvas._updateStatus();
    canvas.updateBoxToggle();
    _layer.draw();
    return;
  }

  // Detection overlays remain available after inpainting and can be toggled
  // independently from the generated mask layers.
  if (state.showDetBoxes && !isCropEditing()) {
    page.textDetections.forEach((det, i) => {
      const g = canvas._createTextGroup(det, i, sr, off);
      const badge = g.getAttr("badgeNode");
      if (det.visible === false) {
        g.visible(false);
        g.listening(false);
        g.draggable(false);
        if (badge) {
          badge.visible(false);
          badge.listening(false);
        }
      }
      addDetGroupToLayer(_layer!, g);
    });
  }

  // Unified text layers are rendered by textTool.renderLayerTextNodes() —
  // one Konva.Text per layer that is both visual and interactive (select,
  // move, resize via transformer, double-click to edit).
  renderLayerTextNodes();
  if (state.activeTool === "crop") _layer.getChildren().forEach((node) => node.listening(false));

  // Re-apply green detection selection after a full rebuild (zoom/toggle).
  if (state.showDetBoxes && !isCropEditing()) {
    applyTextSelection(page._selectedTextIdx ?? null);
    // Badges are layer siblings added before text nodes — raise them so
    // T1/T2 labels stay clickable above dialogue text layers.
    groupRegistry.textGroups().forEach(function (g) {
      const b = g.getAttr("badgeNode");
      if (b && typeof b.moveToTop === "function") b.moveToTop();
    });
  }

  // Mask editing overlay (active inpaint mask outline + optional quick-mask tint)
  if (state.activeTool !== "crop") renderMaskEditOverlay(_layer, page, sr, off);
  else hideMaskEditBar();

  // Handles must sit above detection groups AND text layers.
  const tr = canvas._getTextTransformer();
  if (tr && state.activeTool !== "crop") tr.moveToTop();
  if (state.activeTool !== "crop") renderPerspectiveEditor(_layer);
  renderCropOverlay(_layer, page, sr, off);

  canvas._updateStatus();
  canvas.updateBoxToggle();
  _layer.draw();

  // Selection overlay (marching ants + context bar) follows stage scale/pan
  if (canvas._syncSelectOverlay) canvas._syncSelectOverlay();
  if (canvas.updateScrollbars) canvas.updateScrollbars();
}

/** Drop baked composite for a page (on page removal). */
export { _bakeComposite };
export function invalidateComposite(pageId: string | null): void {
  if (
    !pageId ||
    (state._compositeCache && state._compositeCache.pageId === pageId)
  ) {
    state._compositeCache = null;
  }
}

// ── Public API ──

canvas.render = function (): void {
  _render();
};
canvas.scheduleRender = scheduleRender;
canvas.getStage = function () {
  return _stage;
};
canvas.getLayer = function () {
  return _layer;
};
canvas.getScaleRatio = _getScaleRatio;
canvas.getBaseScaleRatio = _getBaseScaleRatio;
canvas.getOffset = _getOffset;
canvas.TEXT_COLOR = TEXT_COLOR;
