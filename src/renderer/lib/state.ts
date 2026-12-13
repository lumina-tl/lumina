/** Lumina State & Constants */
import type { Page, ToolId } from "../types";

export const CONST = {
  DEFAULT_FONT_SIZE: 18,
  MIN_FONT_SIZE: 8,
  FONT_STEP: 1,
  FONT_FAMILY: "Arial, sans-serif",
  BUBBLE_PADDING: 0.85,
} as const;

export interface AppState {
  // ── Multi-page ──
  pages: Page[];
  activePageIdx: number | null;

  // ── Detection state ──
  isRunning: boolean;
  isTranslating: boolean;
  _modelLoaded: boolean;
  _inpaintLoaded: boolean;

  // ── Canvas state ──
  _resizeTimer: ReturnType<typeof setTimeout> | null;

  // ── Tools ──
  activeTool: ToolId;
  /** System fonts: family + file + style metadata (for FontFace registry) */
  fontList: Array<{
    family: string;
    path: string;
    weight: number;
    italic: boolean;
    postScriptName: string;
  }>;
  sidebarCollapsed: boolean;
  sidebarWidth: number;
  /** Detection box overlays — user-controlled independently from inpaint masks */
  showDetBoxes: boolean;
  /** Non-destructive Before/After preview toggle */
  beforePreview: boolean;
  /** Active inpaint mask ID when Mask Editing Mode is open */
  editingMaskId: string | null;
  /** Quick-mask alpha tint overlay during Mask Editing Mode */
  maskOverlay: boolean;
  /** Layer whose perspective quad handles are currently being edited. */
  editingPerspectiveLayerId: string | null;

  // ── Per-page viewport accessors ──
  _zoomLevel: number;
  _panX: number;
  _panY: number;

  /** Baked static composite (page + masks + cleanup) for the active page. */
  _compositeCache: CompositeCache | null;

  getActivePage(): Page | null;
  addPage(pageObj: Page): number;
  removePage(idx: number): void;
  setActivePage(idx: number): Page | null;
}

/** Canvas static-composite cache entry (render.ts) — baked in IMAGE space,
 * independent of zoom/pan. Rebuilt only when the page, its visibility, or
 * any source bitmap changes (markSourcesDirty / invalidateComposite). */
export interface CompositeCache {
  pageId: string;
  /** Downsample factor of the baked canvas (1 = natural resolution). */
  ds: number;
  bgVisible: boolean;
  canvas: HTMLCanvasElement;
}

export const state: AppState = new (class implements AppState {
  pages: Page[] = [];
  activePageIdx: number | null = null;

  isRunning = false;
  isTranslating = false;
  _modelLoaded = false;
  _inpaintLoaded = false;

  _resizeTimer: ReturnType<typeof setTimeout> | null = null;

  activeTool: ToolId = "select";
  fontList: Array<{
    family: string;
    path: string;
    weight: number;
    italic: boolean;
    postScriptName: string;
  }> = [];
  sidebarCollapsed = false;
  sidebarWidth = 260;
  showDetBoxes = true;
  beforePreview = false;
  editingMaskId: string | null = null;
  maskOverlay = false;
  editingPerspectiveLayerId: string | null = null;

  _zoomLevel = 1;
  _panX = 0;
  _panY = 0;

  _compositeCache: CompositeCache | null = null;

  getActivePage(): Page | null {
    if (this.activePageIdx === null || !this.pages[this.activePageIdx])
      return null;
    return this.pages[this.activePageIdx];
  }

  addPage(pageObj: Page): number {
    this.pages.push(pageObj);
    return this.pages.length - 1;
  }

  removePage(idx: number): void {
    if (idx < 0 || idx >= this.pages.length) return;
    this.pages.splice(idx, 1);
    this.editingMaskId = null;
    if (this.activePageIdx !== null) {
      if (this.activePageIdx >= this.pages.length) {
        this.activePageIdx =
          this.pages.length > 0 ? this.pages.length - 1 : null;
      }
    }
  }

  setActivePage(idx: number): Page | null {
    if (idx < 0 || idx >= this.pages.length) return null;
    this.activePageIdx = idx;
    this.editingMaskId = null;
    return this.pages[idx];
  }
})();

// ── Per-page viewport accessors ──
// Zoom/pan live on each page object so switching pages restores that page's
// own viewport. Reads/writes delegate to the active page.
Object.defineProperties(state, {
  _zoomLevel: {
    get(this: AppState) {
      const p = this.getActivePage();
      return p && p._zoomLevel !== undefined ? p._zoomLevel : 1;
    },
    set(this: AppState, v: number) {
      const p = this.getActivePage();
      if (p) p._zoomLevel = v;
    },
  },
  _panX: {
    get(this: AppState) {
      const p = this.getActivePage();
      return p && p._panX !== undefined ? p._panX : 0;
    },
    set(this: AppState, v: number) {
      const p = this.getActivePage();
      if (p) p._panX = v;
    },
  },
  _panY: {
    get(this: AppState) {
      const p = this.getActivePage();
      return p && p._panY !== undefined ? p._panY : 0;
    },
    set(this: AppState, v: number) {
      const p = this.getActivePage();
      if (p) p._panY = v;
    },
  },
  showDetBoxes: {
    get(this: AppState) {
      const p = this.getActivePage();
      return p && p.showDetBoxes !== undefined ? p.showDetBoxes : true;
    },
    set(this: AppState, v: boolean) {
      const p = this.getActivePage();
      if (p) p.showDetBoxes = v;
    },
  },
});
