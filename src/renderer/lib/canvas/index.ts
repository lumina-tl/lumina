/** Canvas API — shared interface other modules attach to. */
import Konva from "konva";
import { state } from "../state";
import { log } from "../logger";
import { contextMenu } from "../ui/context-menu";
import { consumeRotateClick } from "./rotate-click-guard";
export interface CanvasAPI {
  render(): void;
  /** rAF-coalesced render — prefer during high-frequency interactions */
  scheduleRender(): void;
  getStage(): Konva.Stage | null;
  getLayer(): Konva.Layer | null;
  getScaleRatio(): number;
  getBaseScaleRatio(): number;
  getOffset(): { x: number; y: number };
  TEXT_COLOR: string;

  _clearGroups(): void;
  _createTextGroup(
    det: import("../../types").TextDetection,
    idx: number,
    sr: number,
    off: { x: number; y: number },
  ): Konva.Group;
  _setTextTransformer(t: Konva.Transformer): void;
  _getTextTransformer(): Konva.Transformer | null;
  selectTextDetection(
    idx: number | null,
    opts?: { toggle?: boolean; range?: boolean },
  ): void;
  selectMultipleTextDetections(indices: number[]): void;
  deleteTextDetection(idx: number): void;
  deleteMultipleTextDetections(indices: number[]): void;
  moveTextDetection(idx: number, dir: number): void;
  setTextDetectionText(idx: number, text: string): void;
  selectLayer(
    id: string | null,
    opts?: { toggle?: boolean; range?: boolean; origin?: "canvas" | "sidebar" },
  ): void;
  selectMultipleLayers(ids: string[]): void;
  /** Expand/collapse the inline editor for a text layer (double-click in sidebar) */
  expandLayer(id: string | null): void;
  setLayerText(id: string, field: "source" | "translation", text: string): void;
  toggleLayerVisible(id: string): void;
  toggleLayerLocked(id: string): void;
  toggleAllDialogues(): void;
  deleteLayer(id: string): void;
  deleteMultipleLayers(ids: string[]): void;
  copySelectedLayers(): void;
  cutSelectedLayers(): void;
  pasteLayers(): void;
  pasteExternalImage(dataUrl: string): void;
  /** Insert layer `id` before `insertAt` (clamped to its type group) */
  moveLayerTo(id: string, insertAt: number): void;
  toggleMaskVisible(id: string): void;
  deleteMask(id: string): void;
  setMaskOpacity(id: string, opacity: number): void;
  toggleAllMasks(): void;
  toggleBackgroundVisible(): void;
  addCleanupMask(): void;
  toggleCleanupVisible(): void;
  deleteCleanupMask(): void;
  clearCleanupMask(): void;
  setCleanupOpacity(opacity: number): void;
  /** Sync the header "show detection boxes" toggle with page state */
  updateBoxToggle(): void;
  _refreshTextGroup(idx: number): void;
  _updateStatus(): void;
  _syncSelectOverlay?(): void;
  onToolChange(tool: string): void;

  renderPageStrip(): void;
  switchPage(idx: number): Promise<void>;
  removePage(idx: number): void;
  closePages(indices: number[], keepPage?: import("../../types").Page): Promise<void>;
  reorderPage(fromIdx: number, toIdx: number): void;
  generateThumbnail(
    page: import("../../types").Page,
    maxW?: number,
    maxH?: number,
  ): string | null;

  setZoom(level: number, anchor?: { x: number; y: number }): void;
  zoomIn(): void;
  zoomOut(): void;
  zoomReset(): void;
  toggleBeforeAfter(force?: boolean): void;
  initBindings(): void;
  _initWheelZoom(): void;
  _initZoomControls(): void;
  _initKeyboard(): void;
  _initSidebarResize(): void;
  _initDeselectClick(): void;
  updateScrollbars?(): void;
}

export const canvas: CanvasAPI = {
  render() {},
  scheduleRender() {},
  getStage() {
    return null;
  },
  getLayer() {
    return null;
  },
  getScaleRatio() {
    return 1;
  },
  getBaseScaleRatio() {
    return 1;
  },
  getOffset() {
    return { x: 0, y: 0 };
  },
  TEXT_COLOR: "#00ff88",

  _clearGroups() {},
  _createTextGroup() {
    throw new Error("not implemented");
  },
  _setTextTransformer() {},
  _getTextTransformer() {
    return null;
  },
  selectTextDetection() {},
  selectMultipleTextDetections() {},
  deleteTextDetection() {},
  deleteMultipleTextDetections() {},
  moveTextDetection() {},
  setTextDetectionText() {},
  selectLayer() {},
  selectMultipleLayers() {},
  expandLayer() {},
  setLayerText() {},
  toggleLayerVisible() {},
  toggleLayerLocked() {},
  toggleAllDialogues() {},
  deleteLayer() {},
  deleteMultipleLayers() {},
  copySelectedLayers() {},
  cutSelectedLayers() {},
  pasteLayers() {},
  pasteExternalImage() {},
  moveLayerTo() {},
  toggleMaskVisible() {},
  deleteMask() {},
  setMaskOpacity() {},
  toggleAllMasks() {},
  toggleBackgroundVisible() {},
  addCleanupMask() {},
  toggleCleanupVisible() {},
  deleteCleanupMask() {},
  clearCleanupMask() {},
  setCleanupOpacity() {},
  updateBoxToggle() {},
  _refreshTextGroup() {},
  _updateStatus() {},
  _syncSelectOverlay() {},
  onToolChange() {},

  renderPageStrip() {},
  async switchPage() {},
  removePage() {},
  async closePages() {},
  reorderPage() {},
  generateThumbnail() {
    return null;
  },

  setZoom() {},
  zoomIn() {},
  zoomOut() {},
  zoomReset() {},
  toggleBeforeAfter() {},
  initBindings() {},
  _initWheelZoom() {},
  _initZoomControls() {},
  _initKeyboard() {},
  _initSidebarResize() {},
  _initDeselectClick() {},
};

const _stageCreatedHandlers = new Set<(stage: Konva.Stage) => void>();

export function registerStageCreatedHandler(
  handler: (stage: Konva.Stage) => void,
): void {
  _stageCreatedHandlers.add(handler);
  const stage = canvas.getStage();
  if (stage) handler(stage);
}

export function notifyStageCreated(stage: Konva.Stage): void {
  _stageCreatedHandlers.forEach((handler) => handler(stage));
}

/** Keyboard shortcuts for canvas */
canvas._initKeyboard = function (): void {
  document.addEventListener("keydown", function (e) {
    if (
      e.target instanceof HTMLInputElement ||
      e.target instanceof HTMLTextAreaElement
    )
      return;
    // Delete selected detection
    if (e.key === "Delete" || e.key === "Backspace") {
      // Paint tools own Delete — don't delete text layers while painting.
      const t = state.activeTool;
      if (
        t === "brush" ||
        t === "clone-stamp" ||
        t === "eraser" ||
        t === "bucket" ||
        t === "eyedropper"
      )
        return;
      const page = state.getActivePage();
      if (!page) return;

      const isDetMode = state.showDetBoxes;
      if (isDetMode) {
        const indices =
          page._selectedTextIndices && page._selectedTextIndices.length > 0
            ? [...page._selectedTextIndices]
            : page._selectedTextIdx !== null &&
                page._selectedTextIdx !== undefined
              ? [page._selectedTextIdx]
              : [];
        if (indices.length > 0) {
          e.preventDefault();
          canvas.deleteMultipleTextDetections(indices);
          return;
        }
      }

      const layerIds =
        page._selectedLayerIds && page._selectedLayerIds.length > 0
          ? page._selectedLayerIds.filter((id) => {
              const l = page.layers.find((x) => x.id === id);
              return l && !l.locked;
            })
          : page._selectedLayerId
            ? (() => {
                const l = page.layers.find((x) => x.id === page._selectedLayerId);
                return l && !l.locked ? [page._selectedLayerId] : [];
              })()
            : [];
      if (layerIds.length > 0) {
        e.preventDefault();
        canvas.deleteMultipleLayers(layerIds);
        return;
      }
      return;
    }

    // Ctrl+] (bring forward) / Ctrl+[ (send backward)
    if ((e.ctrlKey || e.metaKey) && (e.key === "]" || e.key === "[")) {
      const page = state.getActivePage();
      if (!page || !page._selectedLayerId) return;
      e.preventDefault();
      const curIdx = page.layers.findIndex((l) => l.id === page._selectedLayerId);
      if (curIdx < 0) return;
      // In page.layers: index 0 is topmost (front), index N-1 is bottommost (back).
      // Ctrl+] (forward) moves closer to index 0 (curIdx - 1)
      // Ctrl+[ (backward) moves closer to index N-1 (curIdx + 2 for insertAt)
      if (e.key === "]") {
        if (curIdx > 0) canvas.moveLayerTo(page._selectedLayerId, curIdx - 1);
      } else {
        if (curIdx < page.layers.length - 1)
          canvas.moveLayerTo(page._selectedLayerId, curIdx + 2);
      }
      return;
    }
  });
};

/** Wire deselect-on-empty-click once */
let _deselectBound = false;
export function resetDeselectBinding(): void {
  _deselectBound = false;
}
canvas._initDeselectClick = function (): void {
  if (_deselectBound) return;
  const stage = canvas.getStage();
  if (!stage) return;
  _deselectBound = true;
  stage.on("click tap", function (e) {
    if (consumeRotateClick()) return;
    if (state.editingPerspectiveLayerId) return;
    const t = state.activeTool;
    if (t === "crop") return;
    if (t === "brush" || t === "clone-stamp" || t === "eraser" || t === "bucket" || t === "eyedropper")
      return;
    if (
      e.target.name().split(/\s+/).some((part) => part.startsWith("perspective-"))
    ) return;
    if (e.target === stage || e.target.getParent() === canvas.getLayer()) {
      canvas.selectTextDetection(null);
    }
  });
  stage.on("contextmenu", function (e) {
    if (state.activeTool === "crop") { e.evt.preventDefault(); return; }
    log.debug("fe", `Stage context menu hit: target=${e.target.name()}`);
    if (e.target !== stage && e.target.getParent() !== canvas.getLayer())
      return;
    e.evt.preventDefault();
    const page = state.getActivePage();
    const pointer = stage.getPointerPosition();
    if (page && pointer) {
      const scale = canvas.getScaleRatio();
      const offset = canvas.getOffset();
      const x = (pointer.x - offset.x) / scale;
      const y = (pointer.y - offset.y) / scale;
      const lockedLayer = page.layers.find((layer) => {
        if (!layer.visible || !layer.locked) return false;
        const rotation = -((layer.typography?.rotation || 0) * Math.PI) / 180;
        const dx = x - layer.bbox.x;
        const dy = y - layer.bbox.y;
        const localX = dx * Math.cos(rotation) - dy * Math.sin(rotation);
        const localY = dx * Math.sin(rotation) + dy * Math.cos(rotation);
        return localX >= 0 && localY >= 0 && localX <= layer.bbox.w && localY <= layer.bbox.h;
      });
      if (lockedLayer) {
        contextMenu.show(e.evt.clientX, e.evt.clientY, [
          {
            labelKey: "ctx.unlock",
            action: () => {
              canvas.toggleLayerLocked(lockedLayer.id);
              canvas.selectLayer(lockedLayer.id);
            },
          },
        ]);
        return;
      }
    }
    contextMenu.show(e.evt.clientX, e.evt.clientY, [
      {
        labelKey: "ctx.deselect",
        action: function () {
          canvas.selectTextDetection(null);
        },
      },
    ]);
  });
};

/** Sync the header "show detection boxes" toggle with page state */
canvas.updateBoxToggle = function (): void {
  const btn = document.getElementById(
    "btn-toggle-boxes",
  ) as HTMLButtonElement | null;
  if (!btn) return;
  const page = state.getActivePage();
  const hasDet =
    !!page && !!page.textDetections && page.textDetections.length > 0;
  btn.disabled = !hasDet;
  btn.classList.toggle("active", !!state.showDetBoxes);
};

/** Init all canvas-related keyboard/UI bindings */
canvas.initBindings = function (): void {
  canvas._initKeyboard();
  canvas._initSidebarResize();
  canvas._initWheelZoom();
  canvas._initZoomControls();
};
