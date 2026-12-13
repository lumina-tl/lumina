/** Mask Editing Mode — contextual Konva overlay + floating bar for InpaintMask. */
import Konva from "konva";
import type { InpaintMask, Page } from "../../../../types";
import * as i18n from "../../../i18n";
import { state } from "../../../state";
import { canvas } from "../../index";
import { sidebar } from "../../../sidebar";
import { tools } from "../../../ui/tools";
import { ui } from "../../../ui";
import { createIcons } from "../../../ui/icons";
import { isPaintTool } from "./guard";

let _bar: HTMLDivElement | null = null;
let _tintCanvas: HTMLCanvasElement | null = null;
let _originalCanvas: HTMLCanvasElement | null = null;

function _getBar(): HTMLDivElement | null {
  if (_bar) return _bar;
  const container = document.getElementById("canvas-container");
  if (!container) return null;
  _bar = document.createElement("div");
  _bar.id = "mask-edit-bar";
  _bar.className = "selectool-bar mask-edit-bar";
  container.appendChild(_bar);
  return _bar;
}

export function hideMaskEditBar(): void {
  if (_bar) _bar.style.display = "none";
}

export function getEditingMask(page: Page | null): InpaintMask | null {
  if (!page || !state.editingMaskId) return null;
  const found = page.inpaintMasks.find((m) => m.id === state.editingMaskId);
  if (!found) {
    state.editingMaskId = null;
    return null;
  }
  return found;
}

export function enterMaskEditMode(id: string): void {
  const page = state.getActivePage();
  if (!page) return;
  const mask = page.inpaintMasks.find((m) => m.id === id);
  if (!mask) return;
  page._selectedMaskId = id;
  state.editingMaskId = id;
  if (!isPaintTool()) {
    tools.setActive("brush");
  }
  canvas.render();
  sidebar.render();
}

export function exitMaskEditMode(): void {
  if (!state.editingMaskId) {
    hideMaskEditBar();
    return;
  }
  state.editingMaskId = null;
  const page = state.getActivePage();
  if (page && page._selectedMaskId) {
    page._selectedMaskId = null;
  }
  hideMaskEditBar();
  canvas.render();
  sidebar.render();
}

function _buildTintCanvas(source: CanvasImageSource): HTMLCanvasElement | null {
  const w =
    "naturalWidth" in source
      ? (source as HTMLImageElement).naturalWidth
      : (source as HTMLCanvasElement).width;
  const h =
    "naturalHeight" in source
      ? (source as HTMLImageElement).naturalHeight
      : (source as HTMLCanvasElement).height;
  if (!w || !h) return null;
  if (!_tintCanvas) _tintCanvas = document.createElement("canvas");
  if (_tintCanvas.width !== w || _tintCanvas.height !== h) {
    _tintCanvas.width = w;
    _tintCanvas.height = h;
  }
  const ctx = _tintCanvas.getContext("2d");
  if (!ctx) return null;
  ctx.clearRect(0, 0, w, h);
  ctx.drawImage(source, 0, 0, w, h);
  ctx.globalCompositeOperation = "source-in";
  ctx.fillStyle = "rgba(233, 69, 96, 0.45)";
  ctx.fillRect(0, 0, w, h);
  ctx.globalCompositeOperation = "source-over";
  return _tintCanvas;
}

function _mkBtn(
  iconName: string,
  label: string | null,
  cls: string,
  onClick: () => void,
  title?: string,
): HTMLButtonElement {
  const b = document.createElement("button");
  b.className = cls;
  if (title) b.title = title;
  const icon = document.createElement("i");
  icon.dataset.lucide = iconName;
  icon.className = "w-3.5 h-3.5 shrink-0";
  b.appendChild(icon);
  if (label) {
    const span = document.createElement("span");
    span.textContent = label;
    b.appendChild(span);
  }
  b.addEventListener("click", (e) => {
    e.stopPropagation();
    onClick();
  });
  return b;
}

function _syncBar(
  page: Page,
  mask: InpaintMask,
  maskIdx: number,
  sr: number,
  off: { x: number; y: number },
): void {
  const bar = _getBar();
  const container = document.getElementById("canvas-container");
  if (!bar || !container) return;

  bar.innerHTML = "";

  const badge = document.createElement("span");
  badge.className = "selectool-bar-count";
  badge.textContent = i18n.t(
    mask.kind === "generative-fill" ? "masks.generativeFillName" : "masks.name",
    {
      index: page.inpaintMasks
        .slice(0, maskIdx + 1)
        .filter((item) =>
          mask.kind === "generative-fill"
            ? item.kind === "generative-fill"
            : item.kind !== "generative-fill",
        ).length,
    },
  );
  bar.appendChild(badge);

  const overlayBtn = _mkBtn(
    "layers",
    i18n.t("masks.overlay"),
    "selectool-bar-btn" + (state.maskOverlay ? " active" : ""),
    () => {
      state.maskOverlay = !state.maskOverlay;
      canvas.render();
    },
    i18n.t("masks.overlayTitle"),
  );
  bar.appendChild(overlayBtn);

  const retryBtn = _mkBtn(
    "refresh-cw",
    null,
    "selectool-bar-btn",
    () => {
      void (mask.kind === "generative-fill"
        ? import("../../../pipeline/generative-fill").then(({ generativeFill }) =>
            generativeFill.regenerate(mask.id, mask.prompt ?? ""),
          )
        : import("../../../pipeline/inpaint").then(({ inpaint }) =>
            inpaint.retryMask(mask.id),
          )
      ).catch((error: unknown) => {
          ui.toast(
            error instanceof Error
              ? error.message
              : i18n.t("masks.retryFailed"),
            "error",
          );
        });
    },
    i18n.t(
      mask.kind === "generative-fill" ? "masks.regenerateFill" : "masks.retryInpaint",
    ),
  );
  bar.appendChild(retryBtn);

  const div = document.createElement("div");
  div.className = "selectool-bar-divider";
  bar.appendChild(div);

  const doneBtn = _mkBtn(
    "check",
    i18n.t("masks.done"),
    "selectool-bar-btn selectool-bar-btn-primary",
    () => exitMaskEditMode(),
  );
  bar.appendChild(doneBtn);

  bar.style.display = "flex";
  createIcons();

  // Position anchored above (or below) the active mask bbox
  const left = off.x + mask.bbox.x * sr;
  const top = off.y + mask.bbox.y * sr;
  const bottom = off.y + (mask.bbox.y + mask.bbox.h) * sr;
  const cw = container.clientWidth;
  const ch = container.clientHeight;
  const bw = bar.offsetWidth || 200;
  const bh = bar.offsetHeight || 32;

  const bx = Math.max(8, Math.min(cw - bw - 8, left));
  const by =
    top - bh - 10 >= 8
      ? top - bh - 10
      : Math.min(ch - bh - 8, bottom + 10);

  bar.style.left = `${Math.round(bx)}px`;
  bar.style.top = `${Math.round(by)}px`;
}

/** Draw active mask bbox outline, optional quick-mask tint, and floating bar. */
export function renderMaskEditOverlay(
  layer: Konva.Layer,
  page: Page,
  sr: number,
  off: { x: number; y: number },
): void {
  const mask = getEditingMask(page);
  if (!mask || state.beforePreview) {
    hideMaskEditBar();
    return;
  }
  const idx = page.inpaintMasks.indexOf(mask);
  const x = off.x + mask.bbox.x * sr;
  const y = off.y + mask.bbox.y * sr;
  const w = mask.bbox.w * sr;
  const h = mask.bbox.h * sr;

  if (state.maskOverlay && mask.image && page.image) {
    const maskWidth =
      "naturalWidth" in mask.image ? mask.image.naturalWidth : mask.image.width;
    const maskHeight =
      "naturalHeight" in mask.image ? mask.image.naturalHeight : mask.image.height;
    if (!_originalCanvas) _originalCanvas = document.createElement("canvas");
    _originalCanvas.width = maskWidth;
    _originalCanvas.height = maskHeight;
    const ctx = _originalCanvas.getContext("2d");
    if (ctx && maskWidth && maskHeight) {
      ctx.drawImage(
        page.image,
        mask.bbox.x,
        mask.bbox.y,
        mask.bbox.w,
        mask.bbox.h,
        0,
        0,
        maskWidth,
        maskHeight,
      );
      ctx.globalCompositeOperation = "destination-in";
      ctx.drawImage(mask.image, 0, 0, maskWidth, maskHeight);
      ctx.globalCompositeOperation = "source-over";
      layer.add(
        new Konva.Image({
          image: _originalCanvas,
          x,
          y,
          width: w,
          height: h,
          listening: false,
        }),
      );
    }

    const tint = _buildTintCanvas(mask.image);
    if (tint) {
      layer.add(
        new Konva.Image({
          name: "mask-edit-tint",
          image: tint,
          x,
          y,
          width: w,
          height: h,
          listening: false,
        }),
      );
    }
  }

  // Contrast-safe double outline so the mask boundary is visible on any page
  layer.add(
    new Konva.Rect({
      name: "mask-edit-outline-bg",
      x,
      y,
      width: w,
      height: h,
      stroke: "rgba(0, 0, 0, 0.65)",
      strokeWidth: 2.5,
      listening: false,
    }),
  );
  layer.add(
    new Konva.Rect({
      name: "mask-edit-outline",
      x,
      y,
      width: w,
      height: h,
      stroke: "#ff5c7a",
      strokeWidth: 1.5,
      dash: [6, 4],
      listening: false,
    }),
  );

  _syncBar(page, mask, idx, sr, off);
}
