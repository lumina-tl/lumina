/** Typography inspector — fixed-height section at top of sidebar. */
import * as storage from "../../storage";
import { setLayerFontSize } from "../../canvas/tools/text/font-fit";
import { invalidateLayout } from "../../canvas/tools/text/layout";
import { createLayoutStrip, refreshLayoutStrip } from "./layout-strip";
import { state } from "../../state";
import * as i18n from "../../i18n";
import { canvas } from "../../canvas/index";
import { history } from "../../history";
import {
  restoreEditorSelection,
  getEditorSelection,
  syncEditorSpans,
} from "../../canvas/tools/text/editor";
import { getEditingLayerId } from "../../canvas/tools/text/shared";
import {
  applySpanStyle,
  getStyleAtSelection,
} from "../../canvas/tools/text/spans";
import { reflowVerticalLayerBbox } from "../../canvas/tools/text/vertical-reflow";
import {
  getGradientAngle,
  getGradientStyle,
  gradientCss,
} from "../../canvas/tools/text/gradient";
import { createEffectsControls } from "./effects";
import { createFontPicker } from "./font-picker";
import { createControls } from "./controls";
import { loadGlobalTypography, saveGlobalTypography } from "../../../types";
import type {
  Page,
  PageLayer,
  TextStyleSpan,
  Typography,
} from "../../../types";

const TYPE_COLLAPSED_KEY = "lumina-type-collapsed";
let _collapsed = storage.getItem(TYPE_COLLAPSED_KEY) === "1";

/** Global type defaults — new layers inherit these (Photoshop-style) */
const _globalType: Typography = loadGlobalTypography();

function selectedTextLayer(page: Page | null): PageLayer | null {
  if (!page || !page._selectedLayerId) return null;
  const layer = page.layers.find(function (l) {
    return l.id === page._selectedLayerId;
  });
  if (!layer) return null;
  if (layer.type === "text-dialogue" || layer.type === "text-free")
    return layer;
  return null;
}

function selectedTextLayers(page: Page | null): PageLayer[] {
  if (!page) return [];
  const selIds =
    page._selectedLayerIds && page._selectedLayerIds.length > 0
      ? page._selectedLayerIds
      : page._selectedLayerId
        ? [page._selectedLayerId]
        : [];
  return page.layers.filter(
    (l) =>
      selIds.includes(l.id) &&
      (l.type === "text-dialogue" || l.type === "text-free"),
  );
}

export const typeSection = {
  isCollapsed(): boolean {
    return _collapsed;
  },

  toggleCollapsed(): void {
    _collapsed = !_collapsed;
    storage.setItem(TYPE_COLLAPSED_KEY, _collapsed ? "1" : "0");
  },

  /** Build DOM once; visibility toggled on each sidebar render */
  build(host: HTMLElement): void {
    host.className =
      "type-section shrink-0 border-b border-surface-3 overflow-y-auto";
    host.id = "type-section";
    host.classList.toggle("type-collapsed", _collapsed);

    // Header — clicking it collapses/expands the section (persisted)
    const header = document.createElement("div");
    header.className = "layer-header type-header";
    header.innerHTML =
      '<i data-lucide="type" class="layer-header-icon"></i>' +
      "<span>" +
      i18n.t("type.title") +
      "</span>";
    const chev = document.createElement("button");
    chev.className = "type-collapse-btn";
    chev.dataset.lucide = _collapsed ? "chevron-down" : "chevron-up";
    chev.title = i18n.t(_collapsed ? "type.expand" : "type.collapse");
    header.appendChild(chev);
    host.appendChild(header);

    const body = document.createElement("div");
    body.className = "p-2 flex flex-col gap-1.5";
    body.id = "type-body";
    host.appendChild(body);
    body.appendChild(createLayoutStrip());

    // Row 1: Font + Color
    const row1 = this._grid("minmax(0,1fr) minmax(0,40px)");
    row1.appendChild(this._field(i18n.t("type.font"), this._fontSelect()));
    row1.appendChild(this._field(i18n.t("type.color"), this._colorInput()));
    body.appendChild(row1);

    // Row 2: Size + Weight + Style
    const row2 = this._grid("minmax(0,1fr) minmax(0,64px) minmax(0,72px)");
    row2.appendChild(this._field(i18n.t("type.size"), this._sizeField()));
    row2.appendChild(this._field(i18n.t("type.weight"), this._weightSelect()));
    row2.appendChild(this._field(i18n.t("type.style"), this._styleSelect()));
    body.appendChild(row2);

    // Row 3: Alignment — horizontal + vertical (full width, split evenly)
    const row3 = this._grid("minmax(0,1fr)");
    const alignGroup = document.createElement("div");
    alignGroup.className = "grid grid-cols-2 gap-1 min-w-0";
    alignGroup.appendChild(this._alignSegmented());
    alignGroup.appendChild(this._vAlignSegmented());
    row3.appendChild(this._field(i18n.t("type.alignment"), alignGroup));
    body.appendChild(row3);

    // Row 4: Border — toggle + flexible color well, compact width stepper
    const row4 = this._grid("minmax(0,1fr) minmax(0,104px)");
    const borderGroup = document.createElement("div");
    borderGroup.className = "flex items-center gap-1 min-w-0";
    borderGroup.appendChild(this._strokeToggle());
    borderGroup.appendChild(this._strokeColorInput());
    row4.appendChild(this._field(i18n.t("type.strokeColor"), borderGroup));
    row4.appendChild(
      this._field(i18n.t("type.strokeWidth"), this._strokeWidth()),
    );
    body.appendChild(row4);

    // Row 5: Outer glow, with presets and editable layer-style controls.
    const row5 = this._grid("26px minmax(0,1fr)");
    row5.appendChild(this._glowToggle());
    row5.appendChild(this._glowControl());
    body.appendChild(row5);

    // Row 6: Text gradient — toggle + preview/preset popover + reverse
    const row6 = this._grid("26px minmax(0,1fr) 26px");
    row6.appendChild(this._gradientToggle());
    row6.appendChild(this._gradientControl());
    row6.appendChild(this._gradientReverseBtn());
    body.appendChild(row6);

    // Row 7: Rotation stepper + compact Auto-fit on the same row
    const row7 = this._grid("minmax(0,1fr) 72px");
    row7.appendChild(
      this._field(i18n.t("type.rotation"), this._rotationField()),
    );
    const autofitBtn = document.createElement("button");
    autofitBtn.id = "type-autofit";
    autofitBtn.className = "type-align-btn type-autofit-btn";
    autofitBtn.textContent = i18n.t("type.auto");
    autofitBtn.title = i18n.t("type.autoFit");
    autofitBtn.addEventListener("click", function () {
      const page: Page | null = state.getActivePage();
      const layer = selectedTextLayer(page);
      if (!layer || !page) return;
      setLayerFontSize(layer, null);
      reflowVerticalLayerBbox(layer, page);
      canvas.render();
      history.snapshot();
      typeSection.refresh();
    });
    row7.appendChild(autofitBtn);
    body.appendChild(row7);
  },

  /** Refresh control values from the selected layer */
  refresh(): void {
    const host = document.getElementById("type-section");
    if (!host) return;
    const page: Page | null = state.getActivePage();
    const layer = selectedTextLayer(page);
    // Always visible; no selection edits the global defaults (which new
    // layers inherit), selection edits the layer. Only layer-bound controls
    // (auto-fit) are disabled without a selection.
    host.classList.remove("hidden");
    host.classList.toggle("type-disabled", false);
    host
      .querySelectorAll<
        HTMLInputElement | HTMLSelectElement | HTMLButtonElement
      >("input, select, button")
      .forEach(function (el) {
        el.disabled = false;
      });
    refreshLayoutStrip();
    if (!layer) {
      const af = host.querySelector<HTMLButtonElement>("#type-autofit");
      if (af) af.disabled = true;
    }
    const editingId = getEditingLayerId();
    const sel = getEditorSelection();
    let t = layer ? layer.typography : _globalType;
    if (layer && editingId === layer.id && sel) {
      t = getStyleAtSelection(layer, sel.start);
    }
    const set = function (id: string, value: string): void {
      const el = host.querySelector<HTMLInputElement | HTMLSelectElement>(
        "#" + id,
      );
      if (el && document.activeElement !== el) el.value = value;
    };
    set("type-font", t.fontFamily || "");
    const trig = host.querySelector<HTMLButtonElement>("#type-font-trigger");
    if (trig) {
      trig.textContent = fontPicker.fontDisplayName(t.fontFamily || null);
      trig.style.fontFamily = fontPicker.fontFamilyCss(t.fontFamily || null);
    }
    set("type-color", t.color);
    set("type-size", t.fontSize === null ? "" : String(t.fontSize));
    set("type-weight", String(t.fontWeight));
    set("type-style", t.fontStyle);
    set("type-stroke-color", t.strokeColor || "#ffffff");
    set("type-stroke-width", String(t.strokeWidth));
    set("type-gradient-start", t.gradientStart || "#111111");
    set("type-gradient-end", t.gradientEnd || "#e94560");
    set("type-gradient-angle", String(Math.round(getGradientAngle(t))));
    set("type-glow-color", t.outerGlowColor || "#63e6ff");
    set(
      "type-glow-opacity",
      String(Math.round((t.outerGlowOpacity ?? 0.75) * 100)),
    );
    set("type-glow-spread", String(t.outerGlowSpread ?? 2));
    set("type-glow-size", String(t.outerGlowSize ?? 12));
    for (const id of [
      "type-glow-opacity",
      "type-glow-spread",
      "type-glow-size",
    ]) {
      const input = host.querySelector<HTMLInputElement>(`#${id}`);
      const output = input?.parentElement?.querySelector("output");
      if (input && output) {
        output.textContent = `${input.value}${id === "type-glow-opacity" ? "%" : "px"}`;
      }
    }
    set("type-rotation", String(Math.round(t.rotation)));

    // Alignment segmented active state
    host
      .querySelectorAll<HTMLButtonElement>("[data-align]")
      .forEach(function (btn) {
        btn.classList.toggle("active", btn.dataset.align === t.align);
      });
    host
      .querySelectorAll<HTMLButtonElement>("[data-valign]")
      .forEach(function (btn) {
        btn.classList.toggle(
          "active",
          btn.dataset.valign === (t.verticalAlign || "middle"),
        );
      });
    // Stroke toggle visual
    const strokeToggle =
      host.querySelector<HTMLButtonElement>("#type-stroke-on");
    if (strokeToggle)
      strokeToggle.classList.toggle(
        "active",
        !!t.strokeColor && t.strokeWidth > 0,
      );
    // Color well dims while the border is off
    const strokeColor =
      host.querySelector<HTMLInputElement>("#type-stroke-color");
    if (strokeColor)
      strokeColor.classList.toggle(
        "off",
        !(t.strokeColor && t.strokeWidth > 0),
      );
    const glowToggle = host.querySelector<HTMLButtonElement>("#type-glow-on");
    if (glowToggle) glowToggle.classList.toggle("active", !!t.outerGlowEnabled);
    const glowPreview = host.querySelector<HTMLElement>("#type-glow-preview");
    if (glowPreview) {
      glowPreview.style.background = `radial-gradient(circle, ${t.outerGlowColor || "#63e6ff"}, transparent 75%)`;
      glowPreview.classList.toggle("off", !t.outerGlowEnabled);
    }
    const glowLabel = host.querySelector<HTMLElement>("#type-glow-label");
    if (glowLabel) {
      glowLabel.textContent = t.outerGlowEnabled
        ? `${Math.round((t.outerGlowOpacity ?? 0.75) * 100)}% · ${t.outerGlowSize ?? 12}px`
        : i18n.t("type.outerGlow");
      glowLabel.classList.toggle("off", !t.outerGlowEnabled);
    }
    const gradientToggle =
      host.querySelector<HTMLButtonElement>("#type-gradient-on");
    if (gradientToggle)
      gradientToggle.classList.toggle("active", !!t.gradientEnabled);
    const gradientPreview = host.querySelector<HTMLElement>(
      "#type-gradient-preview",
    );
    if (gradientPreview) {
      gradientPreview.style.background = gradientCss(t);
      gradientPreview.classList.toggle("off", !t.gradientEnabled);
    }
    const gradStyle = getGradientStyle(t);
    const gradAngle = Math.round(getGradientAngle(t));
    const gradientLabel = host.querySelector<HTMLElement>(
      "#type-gradient-label",
    );
    if (gradientLabel) {
      const styleText = i18n.t(
        gradStyle === "radial"
          ? "type.gradientRadial"
          : gradStyle === "reflected"
            ? "type.gradientReflected"
            : "type.gradientLinear",
      );
      gradientLabel.textContent =
        gradStyle === "radial" ? styleText : `${styleText} · ${gradAngle}°`;
      gradientLabel.classList.toggle("off", !t.gradientEnabled);
    }
    host
      .querySelectorAll<HTMLButtonElement>("[data-grad-style]")
      .forEach(function (btn) {
        btn.classList.toggle("active", btn.dataset.gradStyle === gradStyle);
      });
    host
      .querySelectorAll<HTMLButtonElement>("[data-grad-angle]")
      .forEach(function (btn) {
        btn.classList.toggle(
          "active",
          gradStyle !== "radial" && Number(btn.dataset.gradAngle) === gradAngle,
        );
      });
    const angleRow = host.querySelector<HTMLElement>(
      "#type-gradient-angle-row",
    );
    if (angleRow) angleRow.classList.toggle("off", gradStyle === "radial");
    const gradientStartWell = host.querySelector<HTMLInputElement>(
      "#type-gradient-start",
    );
    if (gradientStartWell)
      gradientStartWell.classList.toggle("off", !t.gradientEnabled);
    const gradientEndWell =
      host.querySelector<HTMLInputElement>("#type-gradient-end");
    if (gradientEndWell)
      gradientEndWell.classList.toggle("off", !t.gradientEnabled);
    // Auto-fit active state (fontSize null = fitted by the box)
    const autoFitBtn = host.querySelector<HTMLButtonElement>("#type-autofit");
    if (autoFitBtn) autoFitBtn.classList.toggle("active", t.fontSize === null);
  },

  // ── Control factories ──

  _grid(cols: string): HTMLElement {
    return controls.grid(cols);
  },
  _field(label: string, control: HTMLElement): HTMLElement {
    return controls.field(label, control);
  },
  _fontSelect(): HTMLElement {
    return fontPicker.fontSelect();
  },
  _colorInput(): HTMLElement {
    return controls.colorInput();
  },
  _sizeField(): HTMLElement {
    return controls.sizeField();
  },
  _weightSelect(): HTMLElement {
    return controls.weightSelect();
  },
  _styleSelect(): HTMLElement {
    return controls.styleSelect();
  },
  _alignSegmented(): HTMLElement {
    return controls.alignSegmented();
  },
  _vAlignSegmented(): HTMLElement {
    return controls.vAlignSegmented();
  },
  _strokeToggle(): HTMLElement {
    return controls.strokeToggle();
  },
  _strokeColorInput(): HTMLElement {
    return controls.strokeColorInput();
  },
  _strokeActive(): boolean {
    return controls.strokeActive();
  },
  _strokeWidth(): HTMLElement {
    return controls.strokeWidth();
  },
  _currentStrokeWidth(): number {
    return controls.currentStrokeWidth();
  },
  _rotationField(): HTMLElement {
    return controls.rotationField();
  },
  _currentStrokeColor(): string | null {
    return controls.currentStrokeColor();
  },
  _glowToggle(): HTMLElement {
    return effects.glowToggle();
  },
  _glowControl(): HTMLElement {
    return effects.glowControl();
  },
  _gradientToggle(): HTMLElement {
    return effects.gradientToggle();
  },
  _gradientControl(): HTMLElement {
    return effects.gradientControl();
  },
  _gradientReverseBtn(): HTMLElement {
    return effects.gradientReverseBtn();
  },

  /** Public interface to apply typography updates */
  apply(patch: Partial<Typography>, opts?: { snapshot?: boolean }): void {
    this._apply(patch, opts);
  },

  /** Apply a partial typography update. With one or more text layers selected
   * it goes to all selected layers; without one it updates the global defaults. */
  _apply(patch: Partial<Typography>, opts?: { snapshot?: boolean }): void {
    const page: Page | null = state.getActivePage();
    const editingId = getEditingLayerId();
    const sel = getEditorSelection();

    // If text inside the active in-place editor is selected, apply to the selected span
    const hasSpanPatch =
      patch.color !== undefined ||
      patch.fontFamily !== undefined ||
      patch.fontSize !== undefined ||
      patch.fontWeight !== undefined ||
      patch.fontStyle !== undefined;
    if (editingId && sel && sel.start < sel.end && hasSpanPatch) {
      const lay = page ? page.layers.find((l) => l.id === editingId) : null;
      if (lay) {
        const spanPatch: Partial<TextStyleSpan> = {};
        if (patch.color !== undefined) spanPatch.color = patch.color;
        if (patch.fontFamily !== undefined)
          spanPatch.fontFamily = patch.fontFamily;
        if (patch.fontSize !== undefined) spanPatch.fontSize = patch.fontSize;
        if (patch.fontWeight !== undefined)
          spanPatch.fontWeight = patch.fontWeight;
        if (patch.fontStyle !== undefined)
          spanPatch.fontStyle = patch.fontStyle;

        if (patch.fontFamily !== undefined || patch.fontSize !== undefined || patch.fontWeight !== undefined || patch.fontStyle !== undefined) invalidateLayout(lay);
        applySpanStyle(lay, sel.start, sel.end, spanPatch);
        canvas.render();
        if (opts?.snapshot !== false) history.snapshot();
        typeSection.refresh();
        syncEditorSpans(lay);
        restoreEditorSelection();
        return;
      }
    }

    const layers = selectedTextLayers(page);
    if (!layers.length) {
      Object.assign(_globalType, patch);
      saveGlobalTypography(_globalType);
      typeSection.refresh();
      return;
    }
    layers.forEach((layer) => {
      const fontSizeOnly = patch.fontSize !== undefined &&
        patch.fontFamily === undefined && patch.fontWeight === undefined && patch.fontStyle === undefined;
      const keepChosenLines = fontSizeOnly && patch.fontSize !== null &&
        layer.layoutVersion === 2 && !!layer.layoutLines?.length;
      if ((patch.fontFamily !== undefined || patch.fontSize !== undefined || patch.fontWeight !== undefined || patch.fontStyle !== undefined) && !keepChosenLines) invalidateLayout(layer);
      const chosenLines = keepChosenLines ? [...layer.layoutLines!] : undefined;
      if (patch.fontSize !== undefined) setLayerFontSize(layer, patch.fontSize);
      if (chosenLines) {
        layer.layoutLines = chosenLines;
        layer.layoutVersion = 2;
      }
      Object.assign(layer.typography, patch);
      // The box rotates WITH the text (Photoshop-style) — keep the bbox
      // rotation in sync so nodeFactory spins the whole group identically.
      if (patch.rotation !== undefined) layer.bbox.rotation = patch.rotation;
    });
    canvas.render();
    if (opts?.snapshot !== false) history.snapshot();
    typeSection.refresh(); // keep toggles/segments/alerts in sync
    restoreEditorSelection();
  },
};

const effects = createEffectsControls({
  apply: (patch, opts) => typeSection._apply(patch, opts),
  getGlobalTypography: () => _globalType,
  getSelectedTextLayer: selectedTextLayer,
  grid: (cols) => typeSection._grid(cols),
  field: (label, control) => typeSection._field(label, control),
  closeFontPicker: () => fontPicker.close(),
});

const fontPicker = createFontPicker({
  apply: (patch) => typeSection._apply(patch),
});

const controls = createControls({
  apply: (patch, opts) => typeSection._apply(patch, opts),
  getCurrentTypography: () => {
    const layer = selectedTextLayer(state.getActivePage());
    return layer ? layer.typography : _globalType;
  },
});
