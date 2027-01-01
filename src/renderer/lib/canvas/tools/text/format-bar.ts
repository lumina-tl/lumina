/** Floating formatting toolbar above active in-place text editor. */
import { canvas } from "../../index";
import { history } from "../../../history";
import { sidebar } from "../../../sidebar";
import { fitBoxToText } from "./box-fit";
import { state } from "../../../state";
import { imgToStage, getEditingLayerId } from "./shared";
import { typeSection } from "../../../sidebar/type-section/index";
import { createIcons } from "../../../ui/icons";
import { removeEditor, getEditorSelection } from "./editor";
import { getStyleAtSelection } from "./spans";
import { fontDisplayName } from "../../../utils/font-loader";
import * as i18n from "../../../i18n";
import * as storage from "../../../storage";
import type { PageLayer } from "../../../../types";
import { beginPerspectiveEdit } from "./perspective-editor";

let _bar: HTMLDivElement | null = null;
let _lastLayerId: string | null = null;
let _targetLayerId: string | null = null;
let _editingMode = false;
let _perspectiveFormatBarOwned = false;
let _customOffset: { dx: number; dy: number } | null = null;
let _flipBottom = false;
let _typingTimer: number | null = null;
const FORMAT_BAR_KEY = "lumina-text-format-bar-enabled";

export function isFormatBarEnabled(): boolean {
  return storage.getItem(FORMAT_BAR_KEY) !== "false";
}

export function setFormatBarEnabled(enabled: boolean): void {
  storage.setItem(FORMAT_BAR_KEY, String(enabled));
  document.getElementById("menu-format-bar")?.setAttribute("aria-checked", String(enabled));
  if (!enabled) {
    hideFormatBar();
  } else {
    const editingId = getEditingLayerId();
    if (editingId) showFormatBar(editingId, { editing: true });
    else syncFormatBarFromSelection();
  }
}

function _getToolbarScale(): number {
  return Math.max(0.65, Math.min(1.25, canvas.getScaleRatio()));
}

export function notifyTyping(): void {
  if (!_bar || _bar.style.display === "none") return;
  _bar.classList.add("text-format-typing");
  if (_typingTimer !== null) {
    window.clearTimeout(_typingTimer);
  }
  _typingTimer = window.setTimeout(() => {
    _bar?.classList.remove("text-format-typing");
    _typingTimer = null;
  }, 750);
}

export function setFormatBarDim(dim: boolean): void {
  if (!_bar || _bar.style.display === "none") return;
  if (dim) {
    _bar.classList.add("text-format-dim");
  } else {
    _bar.classList.remove("text-format-dim");
  }
}

function _getBar(): HTMLDivElement {
  if (_bar) return _bar;
  const container = document.getElementById("canvas-container");
  if (!container) throw new Error("canvas-container not found");
  _bar = document.createElement("div");
  _bar.id = "text-format-bar";
  _bar.className = "text-format-bar";
  _bar.addEventListener("mouseenter", () => {
    if (_typingTimer !== null) {
      window.clearTimeout(_typingTimer);
      _typingTimer = null;
    }
    _bar?.classList.remove("text-format-typing", "text-format-dim");
  });
  container.appendChild(_bar);
  return _bar;
}

function _mkBtn(
  iconName: string,
  cls: string,
  onClick: () => void,
  title?: string,
): HTMLButtonElement {
  const b = document.createElement("button");
  b.className = `text-format-btn ${cls}`.trim();
  if (title) b.title = title;
  // Prevent button click from stealing focus or selection from editor
  b.addEventListener("mousedown", (e) => e.preventDefault());
  b.innerHTML = `<i data-lucide="${iconName}" class="w-3.5 h-3.5 shrink-0"></i>`;
  b.addEventListener("click", onClick);
  return b;
}

function _mkDivider(): HTMLDivElement {
  const d = document.createElement("div");
  d.className = "text-format-divider";
  return d;
}

export function showFormatBar(layerId: string, opts?: { editing?: boolean }): void {
  if (!isFormatBarEnabled()) return;
  _targetLayerId = layerId;
  _editingMode = opts?.editing ?? false;
  const bar = _getBar();
  const page = state.getActivePage();
  if (!page) return;
  const layer = page.layers.find((l) => l.id === layerId);
  if (!layer) return;

  if (_lastLayerId !== layerId) {
    _customOffset = null;
    _flipBottom = false;
    _lastLayerId = layerId;
  }

  bar.innerHTML = "";
  const typo = layer.typography;

  // 0. Drag handle & flip button
  const dragHandle = document.createElement("div");
  dragHandle.className = "text-format-drag-handle";
  dragHandle.title = "Drag to reposition";
  dragHandle.innerHTML = `<i data-lucide="grip-vertical" class="w-3.5 h-3.5"></i>`;
  dragHandle.addEventListener("mousedown", (e) => {
    e.preventDefault();
    e.stopPropagation();
    const container = document.getElementById("canvas-container");
    if (!container) return;
    const startX = e.clientX;
    const startY = e.clientY;
    const scale = _getToolbarScale();
    const styleLeft = Number.parseFloat(bar.style.left);
    const styleTop = Number.parseFloat(bar.style.top);
    const initialLeft = Number.isFinite(styleLeft) ? styleLeft : bar.offsetLeft;
    const initialTop = Number.isFinite(styleTop) ? styleTop : bar.offsetTop;
    const barW = (bar.offsetWidth || 280) * scale;
    const barH = (bar.offsetHeight || 32) * scale;
    const maxLeft = Math.max(8, container.clientWidth - barW - 8);
    const maxTop = Math.max(8, container.clientHeight - barH - 8);

    const onMouseMove = (ev: MouseEvent) => {
      const curLeft = Math.max(
        8,
        Math.min(maxLeft, initialLeft + (ev.clientX - startX)),
      );
      const curTop = Math.max(
        8,
        Math.min(maxTop, initialTop + (ev.clientY - startY)),
      );
      bar.style.left = `${curLeft}px`;
      bar.style.top = `${curTop}px`;

      const id = _targetLayerId ?? getEditingLayerId();
      const pActive = state.getActivePage();
      const targetLay = pActive?.layers.find((l) => l.id === id);
      if (targetLay) {
        const p = imgToStage(targetLay.bbox.x, targetLay.bbox.y);
        const rawScale = canvas.getScaleRatio();
        const coordinateScale = Number.isFinite(rawScale) && rawScale !== 0 ? rawScale : 1;
        _customOffset = {
          dx: (curLeft - p.x) / coordinateScale,
          dy: (curTop - p.y) / coordinateScale,
        };
      }
    };

    const onMouseUp = () => {
      window.removeEventListener("mousemove", onMouseMove);
      window.removeEventListener("mouseup", onMouseUp);
    };

    window.addEventListener("mousemove", onMouseMove);
    window.addEventListener("mouseup", onMouseUp);
  });
  bar.appendChild(dragHandle);

  const flipBtn = _mkBtn(
    "arrow-down-up",
    "",
    () => {
      _customOffset = null;
      _flipBottom = !_flipBottom;
      updateFormatBarPosition();
    },
    "Flip position (top / bottom)",
  );
  bar.appendChild(flipBtn);
  bar.appendChild(_mkDivider());

  // 1. Font selector button
  const fontBtn = document.createElement("button");
  fontBtn.id = "format-font-btn";
  fontBtn.className = "text-format-btn text-format-font-btn";
  fontBtn.title = i18n.t("type.changeFont");
  fontBtn.addEventListener("mousedown", (e) => e.preventDefault());
  const fontName = fontDisplayName(typo.fontFamily);
  fontBtn.innerHTML = `<span>${fontName}</span><i data-lucide="chevron-down" class="w-3 h-3 ml-0.5 opacity-60"></i>`;
  if (typo.fontFamily) fontBtn.style.fontFamily = typo.fontFamily;
  fontBtn.addEventListener("click", () => {
    document.getElementById("type-font-trigger")?.click();
  });
  bar.appendChild(fontBtn);

  bar.appendChild(_mkDivider());

  // 2. Color picker swatch
  const colorWrap = document.createElement("div");
  colorWrap.className = "text-format-color-wrap";
  colorWrap.id = "format-color-wrap";
  colorWrap.title = "Text color";
  colorWrap.style.backgroundColor = typo.color || "#111111";

  const colorInput = document.createElement("input");
  colorInput.type = "color";
  colorInput.id = "format-color-input";
  colorInput.value = typo.color || "#111111";
  colorInput.addEventListener("input", function () {
    colorWrap.style.backgroundColor = this.value;
    typeSection.apply({ color: this.value }, { snapshot: false });
  });
  colorInput.addEventListener("change", function () {
    colorWrap.style.backgroundColor = this.value;
    typeSection.apply({ color: this.value }, { snapshot: true });
  });
  colorWrap.appendChild(colorInput);
  bar.appendChild(colorWrap);

  bar.appendChild(_mkDivider());

  // 3. Font size stepper (- / val / +)
  const decBtn = _mkBtn(
    "minus",
    "",
    () => {
      const cur = typo.fontSize || Math.round(layer.bbox.h * 0.6);
      const next = Math.max(8, cur - 2);
      typeSection.apply({ fontSize: next });
      _refreshSizeDisplay(next);
    },
    "Decrease size",
  );
  bar.appendChild(decBtn);

  const sizeVal = document.createElement("span");
  sizeVal.id = "format-size-val";
  sizeVal.className =
    "text-[0.68rem] font-mono text-zinc-300 px-1 min-w-[20px] text-center";
  sizeVal.textContent = String(typo.fontSize || Math.round(layer.bbox.h * 0.6));
  bar.appendChild(sizeVal);

  const incBtn = _mkBtn(
    "plus",
    "",
    () => {
      const cur = typo.fontSize || Math.round(layer.bbox.h * 0.6);
      const next = Math.min(144, cur + 2);
      typeSection.apply({ fontSize: next });
      _refreshSizeDisplay(next);
    },
    "Increase size",
  );
  bar.appendChild(incBtn);

  bar.appendChild(_mkDivider());

  // 4. Bold toggle
  const boldBtn = _mkBtn(
    "bold",
    typo.fontWeight >= 700 ? "active" : "",
    () => {
      const isBold = typo.fontWeight >= 700;
      const nextWeight = isBold ? 400 : 700;
      typeSection.apply({ fontWeight: nextWeight });
      boldBtn.classList.toggle("active", !isBold);
    },
    "Bold",
  );
  boldBtn.id = "format-bold-btn";
  bar.appendChild(boldBtn);

  // 5. Italic toggle
  const italicBtn = _mkBtn(
    "italic",
    typo.fontStyle === "italic" ? "active" : "",
    () => {
      const isItalic = typo.fontStyle === "italic";
      const nextStyle = isItalic ? "normal" : "italic";
      typeSection.apply({ fontStyle: nextStyle });
      italicBtn.classList.toggle("active", !isItalic);
    },
    "Italic",
  );
  italicBtn.id = "format-italic-btn";
  bar.appendChild(italicBtn);

  bar.appendChild(_mkDivider());

  // 6. Alignments
  for (const align of ["left", "center", "right"] as const) {
    const btn = _mkBtn(
      `align-${align}`,
      typo.align === align ? "active" : "",
      () => {
        typeSection.apply({ align });
        bar.querySelectorAll("[data-format-align]").forEach((el) => {
          el.classList.toggle(
            "active",
            el.getAttribute("data-format-align") === align,
          );
        });
      },
      `Align ${align}`,
    );
    btn.setAttribute("data-format-align", align);
    bar.appendChild(btn);
  }

  bar.appendChild(_mkDivider());

  const fitBtn = _mkBtn("shrink", "", () => {
    const id = _targetLayerId ?? getEditingLayerId();
    const activePage = state.getActivePage();
    const target = activePage?.layers.find((item) => item.id === id);
    if (target && (target.type === "text-free" || target.type === "text-dialogue") && fitBoxToText(target)) {
      canvas.render();
      history.snapshot();
      sidebar.render();
      updateFormatBarPosition();
    }
  }, i18n.t("type.fitBox"));
  fitBtn.id = "format-fit-box-btn";
  bar.appendChild(fitBtn);
  const perspectiveBtn = _mkBtn("panels-top-left", "", () => {
    removeEditor(true);
    if (state.getActivePage()?.layers.includes(layer)) beginPerspectiveEdit(layer);
  }, i18n.t("ctx.perspective"));
  perspectiveBtn.setAttribute("aria-label", i18n.t("ctx.perspective"));
  bar.appendChild(perspectiveBtn);

  // 7. Done commit button
  const doneBtn = _mkBtn(
    "check",
    "text-emerald-400 hover:text-emerald-300",
    () => {
      removeEditor(true);
    },
    "Commit text (Enter)",
  );
  if (_editingMode) {
    bar.appendChild(_mkDivider());
    bar.appendChild(doneBtn);
  }
  bar.appendChild(_mkDivider());
  const closeBtn = _mkBtn("x", "", () => setFormatBarEnabled(false), i18n.t("type.hideFormatBar"));
  closeBtn.id = "format-close-btn";
  closeBtn.setAttribute("aria-label", i18n.t("type.hideFormatBar"));
  bar.appendChild(closeBtn);

  createIcons({ root: bar });
  bar.style.display = "flex";
  updateFormatBarPosition();
}

function _refreshSizeDisplay(size: number): void {
  const el = document.getElementById("format-size-val");
  if (el) el.textContent = String(size);
}

export function updateFormatBar(layer: PageLayer): void {
  if (!_bar || _bar.style.display === "none") return;
  const sel = getEditorSelection();
  const typo = sel
    ? getStyleAtSelection(layer, sel.start)
    : layer.typography;

  const fontBtn = document.getElementById("format-font-btn");
  if (fontBtn) {
    const span = fontBtn.querySelector("span");
    const name = fontDisplayName(typo.fontFamily);
    if (span) span.textContent = name;
    if (typo.fontFamily) fontBtn.style.fontFamily = typo.fontFamily;
  }

  const colorWrap = document.getElementById("format-color-wrap");
  const colorInput = document.getElementById(
    "format-color-input",
  ) as HTMLInputElement | null;
  if (colorWrap && typo.color) colorWrap.style.backgroundColor = typo.color;
  if (colorInput && typo.color) colorInput.value = typo.color;

  const sizeVal = document.getElementById("format-size-val");
  if (sizeVal) {
    sizeVal.textContent = String(
      typo.fontSize || Math.round(layer.bbox.h * 0.6),
    );
  }

  const boldBtn = document.getElementById("format-bold-btn");
  if (boldBtn) boldBtn.classList.toggle("active", typo.fontWeight >= 700);

  const italicBtn = document.getElementById("format-italic-btn");
  if (italicBtn)
    italicBtn.classList.toggle("active", typo.fontStyle === "italic");

  _bar.querySelectorAll("[data-format-align]").forEach((el) => {
    el.classList.toggle(
      "active",
      el.getAttribute("data-format-align") === typo.align,
    );
  });
}

export function updateFormatBarPosition(): void {
  if (!_bar || _bar.style.display === "none") return;
  const id = _targetLayerId ?? getEditingLayerId();
  if (!id) return;
  const page = state.getActivePage();
  if (!page) return;
  const lay = page.layers.find((l) => l.id === id);
  if (!lay) return;

  const rawScale = canvas.getScaleRatio();
  const sr = Number.isFinite(rawScale) && rawScale !== 0 ? rawScale : 1;
  const p = imgToStage(lay.bbox.x, lay.bbox.y);
  const lw = Math.max(8, lay.bbox.w * sr);
  const lh = Math.max(8, lay.bbox.h * sr);

  const scale = _getToolbarScale();
  _bar.style.transform = `scale(${scale})`;
  _bar.style.transformOrigin = "top left";
  const layoutW = _bar.offsetWidth || 280;
  const layoutH = _bar.offsetHeight || 32;
  const barW = layoutW * scale;
  const barH = layoutH * scale;
  const gap = 32 * sr;
  const layerTop = p.y;
  const layerBottom = p.y + lh;

  const container = document.getElementById("canvas-container");
  const maxLeft = Math.max(
    8,
    (container?.clientWidth ?? window.innerWidth) - barW - 8,
  );
  const maxTop = Math.max(
    8,
    (container?.clientHeight ?? window.innerHeight) - barH - 8,
  );

  let left: number;
  let top: number;

  if (_customOffset) {
    left = p.x + _customOffset.dx * sr;
    top = p.y + _customOffset.dy * sr;
  } else {
    left = p.x + lw / 2 - layoutW / 2;
    if (_flipBottom) {
      top = layerTop - barH - gap;
      if (top < 8) top = layerBottom + gap;
    } else {
      top = layerBottom + gap;
      if (top > maxTop) top = layerTop - barH - gap;
    }
  }

  left = Math.max(8, Math.min(left, maxLeft));
  top = Math.max(8, Math.min(top, maxTop));

  _bar.style.left = `${left}px`;
  _bar.style.top = `${top}px`;
}

export function syncFormatBarFromSelection(): void {
  if (_editingMode || _perspectiveFormatBarOwned) return;
  const page = state.getActivePage();
  const ids = page?._selectedLayerIds?.length
    ? page._selectedLayerIds
    : page?._selectedLayerId ? [page._selectedLayerId] : [];
  const layer = ids.length === 1
    ? page?.layers.find((l) => l.id === ids[0])
    : undefined;
  if (state.editingPerspectiveLayerId || page?._selectedFromDetection || page?._selectedFromSidebar || !layer || !layer.visible || layer.locked ||
      (layer.type !== "text-free" && layer.type !== "text-dialogue") ||
      (state.activeTool !== "select" && state.activeTool !== "text")) {
    hideFormatBar();
    return;
  }
  if (_targetLayerId !== layer.id || _editingMode) showFormatBar(layer.id);
  else {
    updateFormatBar(layer);
    updateFormatBarPosition();
  }
}

export function acquirePerspectiveFormatBar(): HTMLDivElement {
  _perspectiveFormatBarOwned = true;
  const bar = _getBar();
  _targetLayerId = null;
  _editingMode = false;
  bar.classList.remove("text-format-typing", "text-format-dim");
  bar.style.display = "flex";
  return bar;
}

export function releasePerspectiveFormatBar(): void {
  _perspectiveFormatBarOwned = false;
  if (_bar) {
    _bar.replaceChildren();
    _bar.style.display = "none";
  }
  syncFormatBarFromSelection();
}

export function hideFormatBar(): void {
  if (_perspectiveFormatBarOwned) return;
  _targetLayerId = null;
  _editingMode = false;
  if (_bar) {
    _bar.style.display = "none";
    _bar.classList.remove("text-format-typing", "text-format-dim");
  }
  if (_typingTimer !== null) {
    window.clearTimeout(_typingTimer);
    _typingTimer = null;
  }
}
