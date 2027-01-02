/** Per-page undo/redo stack (snapshot-based). */
import { state } from "./state";
import { ui } from "./ui";
import { canvas } from "./canvas/index";
import { invalidateComposite } from "./canvas/render";
import { sidebar } from "./sidebar";
import { markDirty } from "./project/dirty";
import { hydrateCleanupCanvas } from "./canvas/tools/paint/shared";
import { resetTransformer } from "./canvas/tools/text/transformer";
import { applyTextSelection } from "./canvas/detection/selection";
import { undoPerspectiveEdit, perspectiveCanUndo, perspectiveEditing } from "./canvas/tools/text/perspective-editor";
import type { Page, PageLayer, TextDetection } from "../types";

/** Convert a Windows path to a loadable file:// URL */
function _fileUrl(p: string): string {
  let norm = p.replace(/\\/g, "/");
  if (!norm.startsWith("/")) norm = "/" + norm;
  return "file://" + encodeURI(norm).replace(/#/g, "%23").replace(/\?/g, "%3F");
}

const MAX_STACK = 50;

interface PageRevision {
  sequence: number;
  data: string;
  layerCanvases: PageLayer["imageCanvas"][];
  maskImages: Page["inpaintMasks"][number]["image"][];
  cleanup?: { path: string; canvas: HTMLCanvasElement };
}

interface HistoryEntry {
  stack: PageRevision[];
  idx: number;
}

/** Snapshot of selection tool transient state for undo/redo. */
export interface SelectionSnapshotState {
  selections: unknown;
  activeId: string | null;
}

type SelectionCapture = () => SelectionSnapshotState | null;
type SelectionRestore = (s: SelectionSnapshotState) => void;

let _captureSelections: SelectionCapture | null = null;
let _restoreSelections: SelectionRestore | null = null;

/** Register selection tool serializers for history snapshots. */
export function setSelectionHistoryHandlers(
  capture: SelectionCapture | null,
  restore: SelectionRestore | null,
): void {
  _captureSelections = capture;
  _restoreSelections = restore;
}

let _sequence = 0;
const _entries = new WeakMap<Page, HistoryEntry>();
const _pageOrderHistory: { pages: Page[]; sequence: number }[] = [];
let _pageOrderIndex = -1;

function _entry(page: Page): HistoryEntry {
  let e = _entries.get(page);
  if (!e) {
    e = { stack: [], idx: -1 };
    _entries.set(page, e);
  }
  return e;
}

function _copyCanvas(source: HTMLCanvasElement): HTMLCanvasElement | undefined {
  const copy = document.createElement("canvas");
  copy.width = source.width;
  copy.height = source.height;
  const ctx = copy.getContext("2d");
  if (!ctx) return undefined;
  ctx.drawImage(source, 0, 0);
  return copy;
}

function _captureCleanup(page: Page, previous?: PageRevision): PageRevision["cleanup"] {
  const mask = page.cleanupMask;
  if (!mask?.imagePath) return undefined;
  if (previous?.cleanup?.path === mask.imagePath) return previous.cleanup;
  if (!mask.cleanupCanvas || mask._hydrated === false) return undefined;
  const canvas = _copyCanvas(mask.cleanupCanvas);
  return canvas && { path: mask.imagePath, canvas };
}

function _capturePage(page: Page, data: string, sequence: number, previous?: PageRevision): PageRevision {
  return {
    sequence, data,
    layerCanvases: page.layers.map(layer => layer.imageCanvas),
    maskImages: page.inpaintMasks.map(mask => mask.image),
    cleanup: _captureCleanup(page, previous),
  };
}

/** Serialize one page's editable state (images not serialized). */
function _serializePage(p: Page): string {
  const serializedLayers = (p.layers || []).map((l) => {
    if (l.type === "image" && !l.imageOriginalTransform) {
      l.imageOriginalTransform = { bbox: { ...l.bbox }, rotation: l.typography?.rotation || 0, mirror: l.mirror };
    }
    if (l.type === "image" && l.imageCanvas) {
      const copy = { ...l };
      delete copy.imageCanvas;
      return copy;
    }
    return l;
  });

  return JSON.stringify({
    crop: p.crop ?? null,
    textDetections: p.textDetections,
    showDetBoxes: p.showDetBoxes !== false,
    _pipelineDetectionDone: p._pipelineDetectionDone,
    _pipelineOcrDone: p._pipelineOcrDone,
    _pipelineTranslationDone: p._pipelineTranslationDone,
    _pipelineInpaintDone: p._pipelineInpaintDone,
    _cleanOnlyProcessed: p._cleanOnlyProcessed,
    _cleanOnlyDetectionDone: p._cleanOnlyDetectionDone,
    _selectedTextIdx: p._selectedTextIdx,
    _selectedTextIndices: p._selectedTextIndices,
    layers: serializedLayers,
    _selectedLayerId: p._selectedLayerId,
    _selectedLayerIds: p._selectedLayerIds,
    inpaintMasks: p.inpaintMasks.map((m) => ({
      id: m.id,
      bbox: m.bbox,
      sourceBox: m.sourceBox,
      detectionIds: m.detectionIds?.slice(),
      sourceType: m.sourceType,
      kind: m.kind,
      prompt: m.prompt,
      selectionShapes: m.selectionShapes,
      imagePath: m.imagePath,
      visible: m.visible,
      opacity: m.opacity,
    })),
    cleanupMask: p.cleanupMask
      ? {
          id: p.cleanupMask.id,
          visible: p.cleanupMask.visible,
          opacity: p.cleanupMask.opacity,
          imagePath: p.cleanupMask.imagePath,
        }
      : null,
    backgroundVisible: p.backgroundVisible,
    selections: _captureSelections ? _captureSelections() : null,
  });
}

interface PageSnapshot {
  crop?: Page["crop"];
  textDetections: unknown;
  showDetBoxes?: boolean;
  _pipelineDetectionDone?: boolean;
  _pipelineOcrDone?: boolean;
  _pipelineTranslationDone?: boolean;
  _pipelineInpaintDone?: boolean;
  _cleanOnlyProcessed?: boolean;
  _cleanOnlyDetectionDone?: boolean;
  _selectedTextIdx: number | null;
  _selectedTextIndices?: number[];
  layers: unknown;
  _selectedLayerId: string | null;
  _selectedLayerIds?: string[];
  backgroundVisible?: boolean;
  selections?: SelectionSnapshotState | null;
  inpaintMasks?: Array<{
    id: string;
    bbox: { x: number; y: number; w: number; h: number };
    sourceBox?: { x: number; y: number; w: number; h: number };
    detectionIds?: string[];
    sourceType?: string;
    imagePath: string;
    visible: boolean;
    opacity: number;
  }>;
  cleanupMask?: {
    id: string;
    visible: boolean;
    opacity: number;
    imagePath: string | null;
  } | null;
}

/** Re-hydrate mask PNGs from imagePath after deserialization. */
export function hydrateMaskImages(page: Page): void {
  (page.inpaintMasks || []).forEach((m) => {
    if (m.image) return;
    const img = new Image();
    img.onload = function () {
      if (!page.inpaintMasks.includes(m)) return;
      m.image = img;
      if (state.getActivePage() === page) {
        invalidateComposite(page.fileName);
        canvas.render();
      }
    };
    img.onerror = function () {
      /* patch file missing — mask stays hidden */
    };
    img.src = _fileUrl(m.imagePath);
  });
}

/** Re-hydrate image layer canvases from imagePath after deserialization. */
export function hydrateLayerImages(page: Page): void {
  (page.layers || []).forEach((l) => {
    if (l.type === "image" && l.imagePath) {
      l.imageMissing = false;
      if (!(l.imageCanvas instanceof HTMLCanvasElement)) {
        delete l.imageCanvas;
      }
      if (l.imageCanvas instanceof HTMLCanvasElement) return;
      const img = new Image();
      img.onload = function () {
        const c = document.createElement("canvas");
        c.width = img.naturalWidth;
        c.height = img.naturalHeight;
        const ctx = c.getContext("2d");
        ctx?.drawImage(img, 0, 0);
        l.imageCanvas = c;
        l.imageMissing = false;
        if (state.getActivePage() === page) {
          canvas.render();
          sidebar.render();
        }
      };
      img.onerror = function () {
        l.imageMissing = true;
        if (state.getActivePage() === page) {
          sidebar.render();
        }
      };
      img.src = _fileUrl(l.imagePath);
    } else if (l.type === "image") {
      l.imageMissing = !l.imageCanvas;
    }
  });
}

export const history = {
  _restoring: false,

  _activeEntry(): HistoryEntry | null {
    const page = state.getActivePage();
    return page ? _entries.get(page) ?? null : null;
  },

  /** Ensure every page has a baseline snapshot. */
  reset(): void {
    state.pages.forEach(function (p) {
      const e = _entry(p);
      if (e.stack.length === 0) {
        e.stack = [_capturePage(p, _serializePage(p), 0)];
        e.idx = 0;
      }
    });
    _pageOrderHistory.splice(0, _pageOrderHistory.length, { pages: state.pages.slice(), sequence: 0 });
    _pageOrderIndex = 0;
    this._updateButtons();
  },

  /** Record the page order as one undoable operation. */
  snapshotPageOrder(): void {
    if (this._restoring) return;
    const order = state.pages.slice();
    const current = _pageOrderHistory[_pageOrderIndex]?.pages;
    if (current && current.length === order.length && current.every((page, i) => page === order[i])) return;
    _pageOrderHistory.length = _pageOrderIndex + 1;
    for (const page of order) {
      const entry = _entries.get(page);
      if (entry) entry.stack.length = entry.idx + 1;
    }
    _pageOrderHistory.push({ pages: order, sequence: ++_sequence });
    if (_pageOrderHistory.length > MAX_STACK) _pageOrderHistory.shift();
    _pageOrderIndex = _pageOrderHistory.length - 1;
    markDirty();
    this._updateButtons();
  },

  /** Push a snapshot for the active page after a mutation. */
  snapshot(opts?: { dirty?: boolean }): void {
    const page = state.getActivePage();
    if (page) this.snapshotPage(page, opts);
  },

  /** Push a snapshot for a page that may not be active. */
  snapshotPage(page: Page, opts?: { dirty?: boolean }): void {
    if (this._restoring) return;
    const e = _entry(page);
    const data = _serializePage(page);
    const current = e.stack[e.idx];
    if (current?.data === data) return;
    _pageOrderHistory.length = _pageOrderIndex + 1;
    e.stack.length = e.idx + 1;
    e.stack.push(_capturePage(page, data, ++_sequence, current));
    if (e.stack.length > MAX_STACK) e.stack.shift();
    e.idx = e.stack.length - 1;
    if (!opts || opts.dirty !== false) markDirty();
    this._updateButtons();
  },

  /** Overwrite newest snapshot to merge async steps into one undo. */
  replace(): void {
    if (this._restoring) return;
    const page = state.getActivePage();
    if (!page) return;
    const e = _entry(page);
    if (e.idx !== e.stack.length - 1) return; // only the newest entry
    const data = _serializePage(page);
    const current = e.stack[e.idx];
    if (!current || current.data === data) return;
    e.stack[e.idx] = _capturePage(page, data, current.sequence, current);
    markDirty();
    this._updateButtons();
  },

  undo(): void {
    if (undoPerspectiveEdit()) return;
    this._step(-1);
  },

  redo(): void {
    if (perspectiveEditing()) return;
    this._step(1);
  },

  _step(direction: -1 | 1): void {
    const page = state.getActivePage();
    const entry = this._activeEntry();
    const undo = direction === -1;
    const order = undo
      ? (_pageOrderIndex > 0 ? _pageOrderHistory[_pageOrderIndex] : undefined)
      : _pageOrderHistory[_pageOrderIndex + 1];
    const edit = entry && (undo
      ? (entry.idx > 0 ? entry.stack[entry.idx] : undefined)
      : entry.stack[entry.idx + 1]);
    if (order && (!edit || (undo ? order.sequence > edit.sequence : order.sequence < edit.sequence))) {
      _pageOrderIndex += direction;
      state.pages.splice(0, state.pages.length, ..._pageOrderHistory[_pageOrderIndex].pages);
      if (page) state.activePageIdx = state.pages.indexOf(page);
      canvas.renderPageStrip();
      ui.updatePageIndicator();
    } else if (edit && entry && page) {
      entry.idx += direction;
      this._applyPage(page, entry.stack[entry.idx]);
    } else return;
    markDirty();
    this._updateButtons();
  },

  canUndo(): boolean {
    if (perspectiveEditing()) return perspectiveCanUndo();
    const e = this._activeEntry();
    return _pageOrderIndex > 0 || (!!e && e.idx > 0);
  },

  canRedo(): boolean {
    if (perspectiveEditing()) return false;
    const e = this._activeEntry();
    return _pageOrderIndex < _pageOrderHistory.length - 1 || (!!e && e.idx < e.stack.length - 1);
  },

  /** Drop a page's history when the page is removed */
  forgetPage(page: Page): void {
    _entries.delete(page);
    const pages = state.pages.filter(p => _entries.has(p));
    _pageOrderHistory.splice(0, _pageOrderHistory.length, { pages, sequence: 0 });
    _pageOrderIndex = 0;
    this._updateButtons();
  },

  /** Restore a serialized snapshot into live state for one page */
  _applyPage(page: Page, revision: PageRevision): void {
    const snap = JSON.parse(revision.data) as PageSnapshot;
    this._restoring = true;
    state.editingPerspectiveLayerId = null;

    const prevLayerImages = new Map(
      page.layers.filter(layer => layer.imagePath && layer.imageCanvas)
        .map(layer => [layer.imagePath, layer.imageCanvas]),
    );
    const layers = (snap.layers as PageLayer[]) || [];
    page.layers = layers;
    page.layers.forEach((layer, index) => {
      if (layer.type !== "image") return;
      layer.imageCanvas = revision.layerCanvases[index] ?? prevLayerImages.get(layer.imagePath);
    });
    const validLayerIds = new Set(layers.map((l) => l.id));
    const rawLayerIds =
      snap._selectedLayerIds ||
      (snap._selectedLayerId ? [snap._selectedLayerId] : []);
    const filteredLayerIds = rawLayerIds.filter((id) => validLayerIds.has(id));
    page._selectedFromDetection = false;
    page._selectedLayerIds = filteredLayerIds;
    page._selectedLayerId =
      filteredLayerIds.length > 0
        ? filteredLayerIds[filteredLayerIds.length - 1]
        : null;

    page.crop = snap.crop ?? null;
    const dets = (snap.textDetections as TextDetection[]) || [];
    page.textDetections = dets;
    if (typeof snap.showDetBoxes === "boolean") page.showDetBoxes = snap.showDetBoxes;
    page._pipelineDetectionDone = snap._pipelineDetectionDone;
    page._pipelineOcrDone = snap._pipelineOcrDone;
    page._pipelineTranslationDone = snap._pipelineTranslationDone;
    page._pipelineInpaintDone = snap._pipelineInpaintDone;
    page._cleanOnlyProcessed = snap._cleanOnlyProcessed;
    page._cleanOnlyDetectionDone = snap._cleanOnlyDetectionDone;
    const detCount = dets.length;
    const rawTextIndices =
      snap._selectedTextIndices ||
      (snap._selectedTextIdx !== null && snap._selectedTextIdx !== undefined
        ? [snap._selectedTextIdx]
        : []);
    const filteredTextIndices = rawTextIndices.filter(
      (i) => typeof i === "number" && i >= 0 && i < detCount,
    );
    page._selectedTextIndices = filteredTextIndices;
    page._selectedTextIdx =
      filteredTextIndices.length > 0
        ? filteredTextIndices[filteredTextIndices.length - 1]
        : null;

    // Always collapse editor on undo/redo — double-click to re-expand.
    page._expandedLayerId = null;
    if (typeof snap.backgroundVisible === "boolean")
      page.backgroundVisible = snap.backgroundVisible;

    const prevMaskImages = new Map(
      (page.inpaintMasks || []).map((m) => [m.imagePath, m.image]),
    );
    const masks = (snap.inpaintMasks || []).map((m, index) => ({
      ...m,
      image:
        revision.maskImages[index] ??
        prevMaskImages.get(m.imagePath) ??
        undefined,
    }));
    page.inpaintMasks = masks as never;

    // Cleanup raster layer: preserve the runtime canvas when the imagePath
    // hasn't changed; only drop + rehydrate when it points to a different file.
    if (snap.cleanupMask) {
      const reusableCanvas =
        page.cleanupMask?.imagePath === snap.cleanupMask.imagePath &&
        page.cleanupMask?._hydrated !== false && page.cleanupMask?.cleanupCanvas;
      page.cleanupMask = {
        id: snap.cleanupMask.id,
        visible: snap.cleanupMask.visible,
        opacity: snap.cleanupMask.opacity,
        imagePath: snap.cleanupMask.imagePath,
        cleanupCanvas: reusableCanvas || (revision.cleanup ? _copyCanvas(revision.cleanup.canvas) : undefined),
      };
    } else {
      page.cleanupMask = null;
    }
    // Re-hydrate only masks whose images were dropped (new/changed paths).
    hydrateMaskImages(page);
    hydrateLayerImages(page);
    if (!page.cleanupMask?.cleanupCanvas && page.cleanupMask?.imagePath)
      hydrateCleanupCanvas(page);
    else if (page.cleanupMask?.cleanupCanvas)
      page.cleanupMask._hydrated = true;
    // The composite bake is stale after undo (masks/cleanup changed) —
    // invalidate so the next render re-bakes from the restored state.
    invalidateComposite(page.fileName);
    // Selections are transient but undoable — bring them back with the
    // page so Ctrl+Z removes the rectangle/lasso that was just drawn.
    if (_restoreSelections)
      _restoreSelections(
        snap.selections ?? { selections: [], activeId: null },
      );
    resetTransformer();
    canvas._clearGroups();
    canvas.render();
    canvas.updateBoxToggle();
    applyTextSelection(page._selectedTextIdx ?? null);
    if (sidebar && sidebar.render) sidebar.render();
    this._restoring = false;
  },

  _updateButtons(): void {
    const u = document.getElementById("btn-undo") as HTMLButtonElement | null;
    const r = document.getElementById("btn-redo") as HTMLButtonElement | null;
    if (u) u.disabled = !this.canUndo();
    if (r) r.disabled = !this.canRedo();
  },
};
