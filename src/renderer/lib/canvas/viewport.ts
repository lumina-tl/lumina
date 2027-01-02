/** Lumina Canvas — Viewport (zoom, pan, sidebar resize) */
import { state } from "../state";
import { ui } from "../ui";
import { canvas } from "./index";
import { visiblePageBounds } from "./render";

/** Zoom constants — zoom level is relative to "fit" (1 = fit) */
const ZOOM_MAX = 64;
const ZOOM_MIN = 0.1;
const ZOOM_STEP = 1.2;

/** Clamp pan so the image can never be dragged fully out of view */
export function clampPan(): void {
  const container = document.getElementById("canvas-container");
  const page = state.getActivePage();
  if (!container || !page) {
    state._panX = 0;
    state._panY = 0;
    if (canvas.updateScrollbars) canvas.updateScrollbars();
    return;
  }
  const sr = canvas.getBaseScaleRatio();
  const bounds = visiblePageBounds(page);
  const imgW = bounds.w * sr * (state._zoomLevel || 1);
  const imgH = bounds.h * sr * (state._zoomLevel || 1);
  const cw = container.clientWidth;
  const ch = container.clientHeight;

  // Keep at least 50% of the image visible
  const marginX = Math.max(imgW, cw) / 2;
  const marginY = Math.max(imgH, ch) / 2;

  state._panX = Math.max(-marginX, Math.min(marginX, state._panX || 0));
  state._panY = Math.max(-marginY, Math.min(marginY, state._panY || 0));
  if (canvas.updateScrollbars) canvas.updateScrollbars();
}
const _clampPan = clampPan;

/** Set zoom level (1 = fit). anchor: optional {x,y} screen point to zoom around */
canvas.setZoom = function (level, anchor) {
  const old = state._zoomLevel || 1;
  const next = Math.max(ZOOM_MIN, Math.min(ZOOM_MAX, level));
  if (next === old) return;

  if (anchor && next > old) {
    const container = document.getElementById("canvas-container");
    if (container) {
      const rect = container.getBoundingClientRect();
      const cx =
        anchor.x - rect.left - container.clientWidth / 2 - (state._panX || 0);
      const cy =
        anchor.y - rect.top - container.clientHeight / 2 - (state._panY || 0);
      const ratio = next / old;
      state._panX = (state._panX || 0) + cx * (1 - ratio);
      state._panY = (state._panY || 0) + cy * (1 - ratio);
    }
  } else {
    const ratio = next / old;
    state._panX = (state._panX || 0) * ratio;
    state._panY = (state._panY || 0) * ratio;
  }

  state._zoomLevel = next;
  _clampPan();
  ui.updateZoom();
  canvas.scheduleRender();
};

canvas.zoomIn = function () {
  canvas.setZoom((state._zoomLevel || 1) * ZOOM_STEP);
};

canvas.zoomOut = function () {
  canvas.setZoom((state._zoomLevel || 1) / ZOOM_STEP);
};

/** Reset zoom to fit AND re-center pan */
canvas.zoomReset = function () {
  state._zoomLevel = 1;
  state._panX = 0;
  state._panY = 0;
  ui.updateZoom();
  canvas.scheduleRender();
};

/** Wheel:
 * - Alt + wheel: pan vertically
 * - Shift + wheel: pan horizontally
 * - Trackpad horizontal swipe: pan horizontally
 * - Ctrl + wheel or plain wheel: zoom at cursor
 */
canvas._initWheelZoom = function (): void {
  const container = document.getElementById("canvas-container");
  if (!container) return;
  container.addEventListener(
    "wheel",
    function (e) {
      const page = state.getActivePage();
      if (!page) return;
      e.preventDefault();
      // 1. Alt + wheel -> Vertical pan
      if (e.altKey && !e.ctrlKey) {
        state._panY = (state._panY || 0) - e.deltaY;
        clampPan();
        canvas.scheduleRender();
        return;
      }

      // 2. Shift + wheel -> Horizontal pan
      if (e.shiftKey && !e.ctrlKey) {
        const delta = Math.abs(e.deltaX) > 0 ? e.deltaX : e.deltaY;
        state._panX = (state._panX || 0) - delta;
        clampPan();
        canvas.scheduleRender();
        return;
      }

      // 3. Trackpad 2-finger horizontal swipe (without modifiers)
      if (
        !e.ctrlKey &&
        !e.altKey &&
        !e.shiftKey &&
        Math.abs(e.deltaX) > 0 &&
        Math.abs(e.deltaX) > Math.abs(e.deltaY)
      ) {
        state._panX = (state._panX || 0) - e.deltaX;
        clampPan();
        canvas.scheduleRender();
        return;
      }

      // 4. Ctrl + wheel OR plain wheel -> Zoom at cursor
      if (e.deltaY < 0) {
        canvas.setZoom((state._zoomLevel || 1) * ZOOM_STEP, {
          x: e.clientX,
          y: e.clientY,
        });
      } else {
        canvas.setZoom((state._zoomLevel || 1) / ZOOM_STEP, {
          x: e.clientX,
          y: e.clientY,
        });
      }
    },
    { passive: false },
  );
};

/** Pan via select-tool background drag or middle-mouse drag */
let _panBound = false;
let _panWindowBound = false;
let _isSpaceDown = false;

export function isSpacePressed(): boolean {
  return _isSpaceDown;
}

const _panState = {
  active: false,
  last: null as { x: number; y: number } | null,
};

/** Reset so next bindPanWhenStageReady() re-binds to a fresh stage. */
export function resetPanBinding(): void {
  _panBound = false;
  _panState.active = false;
  _panState.last = null;
  _isSpaceDown = false;
}

export function bindPanWhenStageReady(): void {
  if (!canvas.getStage()) return;
  // Window-level listeners survive stage destroy — register once
  if (!_panWindowBound) {
    _panWindowBound = true;
    window.addEventListener("keydown", function (e) {
      if (
        e.code === "Space" &&
        !(
          e.target instanceof HTMLInputElement ||
          e.target instanceof HTMLTextAreaElement
        )
      ) {
        _isSpaceDown = true;
        const container = document.getElementById("canvas-container");
        if (container && !_panState.active) container.style.cursor = "grab";
      }
    });
    window.addEventListener("keyup", function (e) {
      if (e.code === "Space") {
        _isSpaceDown = false;
        const container = document.getElementById("canvas-container");
        if (container && !_panState.active) {
          const t = state.activeTool;
          const isPaint =
            t === "brush" ||
            t === "clone-stamp" ||
            t === "eraser" ||
            t === "bucket" ||
            t === "eyedropper";
          container.style.cursor =
            t === "lasso" || t === "rect"
              ? "crosshair"
              : t === "text"
                ? "text"
                : isPaint
                  ? "none"
                  : "default";
        }
      }
    });
    window.addEventListener("blur", function () {
      _isSpaceDown = false;
      _panState.active = false;
      _panState.last = null;
      const container = document.getElementById("canvas-container");
      if (container) container.style.cursor = "default";
    });
    window.addEventListener("mousemove", function (e) {
      if (!_panState.active || !_panState.last) return;
      state._panX = (state._panX || 0) + (e.clientX - _panState.last.x);
      state._panY = (state._panY || 0) + (e.clientY - _panState.last.y);
      _panState.last = { x: e.clientX, y: e.clientY };
      _clampPan();
      canvas.scheduleRender();
    });
    window.addEventListener("mouseup", function () {
      if (!_panState.active) return;
      _panState.active = false;
      _panState.last = null;
      const container = document.getElementById("canvas-container");
      if (!container) return;
      const t = state.activeTool;
      const isPaint =
        t === "brush" || t === "clone-stamp" || t === "eraser" || t === "bucket" || t === "eyedropper";
      container.style.cursor =
        t === "lasso" || t === "rect"
          ? "crosshair"
          : t === "text"
            ? "text"
            : isPaint
              ? "none"
              : "default";
    });
  }
  if (_panBound) return;
  _panBound = true;
  // Stage-level listener — re-bound on each new stage
  const s = canvas.getStage()!;
  s.on("mousedown touchstart", function (e) {
    const middleBtn = e.evt && e.evt.button === 1;
    if (!middleBtn && !(_isSpaceDown && e.evt.button === 0)) return;
    _panState.active = true;
    _panState.last = { x: e.evt.clientX, y: e.evt.clientY };
    const container = document.getElementById("canvas-container");
    if (container) container.style.cursor = "grabbing";
    e.evt.preventDefault();
  });
}

/** Wire zoom control buttons in the overlay */
canvas._initZoomControls = function (): void {
  const btnIn = document.getElementById("btn-zoom-in");
  const btnOut = document.getElementById("btn-zoom-out");
  const btnFit = document.getElementById("btn-zoom-fit");
  if (btnIn)
    btnIn.addEventListener("click", function () {
      canvas.zoomIn();
    });
  if (btnOut)
    btnOut.addEventListener("click", function () {
      canvas.zoomOut();
    });
  if (btnFit)
    btnFit.addEventListener("click", function () {
      canvas.zoomReset();
    });

  const btnBeforeAfter = document.getElementById("btn-before-after");
  const syncBeforeAfterBtn = function (): void {
    if (!btnBeforeAfter) return;
    const on = state.beforePreview;
    btnBeforeAfter.classList.toggle("bg-lumina", on);
    btnBeforeAfter.classList.toggle("border-lumina", on);
    btnBeforeAfter.classList.toggle("text-white", on);
    btnBeforeAfter.classList.toggle("bg-surface-1", !on);
    btnBeforeAfter.classList.toggle("border-surface-3", !on);
    btnBeforeAfter.classList.toggle("text-text-secondary", !on);
  };
  canvas.toggleBeforeAfter = function (force?: boolean): void {
    state.beforePreview =
      typeof force === "boolean" ? force : !state.beforePreview;
    syncBeforeAfterBtn();
    canvas.render();
  };
  if (btnBeforeAfter) {
    btnBeforeAfter.addEventListener("click", function () {
      canvas.toggleBeforeAfter();
    });
  }
};

/** Sidebar resize */
canvas._initSidebarResize = function (): void {
  const sidebarEl = document.getElementById("sidebar");
  const resizeHandle = document.getElementById("sidebar-resize");
  if (!sidebarEl || !resizeHandle) return;

  let dragging = false;
  resizeHandle.addEventListener("mousedown", function (e) {
    dragging = true;
    e.preventDefault();
  });
  document.addEventListener("mousemove", function (e) {
    if (!dragging) return;
    let newWidth = window.innerWidth - e.clientX;
    newWidth = Math.max(180, Math.min(400, newWidth));
    sidebarEl.style.width = newWidth + "px";
    state.sidebarWidth = newWidth;
  });
  document.addEventListener("mouseup", function () {
    if (dragging) {
      dragging = false;
      canvas.render();
    }
  });
};
