/** Typography inspector — fixed-height section at top of sidebar. */
import * as storage from "../storage";
import { state } from "../state";
import * as i18n from "../i18n";
import { canvas } from "../canvas/index";
import { history } from "../history";
import { createIcons } from "../ui/icons";
import { internalFontName } from "../utils/font-loader";
import { fontMarketModal } from "../font-market/modal";
import {
  restoreEditorSelection,
  getEditorSelection,
  syncEditorSpans,
} from "../canvas/tools/text/editor";
import { getEditingLayerId } from "../canvas/tools/text/shared";
import { applySpanStyle, getStyleAtSelection } from "../canvas/tools/text/spans";
import { reflowVerticalLayerBbox } from "../canvas/tools/text/vertical-reflow";
import { loadGlobalTypography, saveGlobalTypography } from "../../types";
import type { Page, PageLayer, TextStyleSpan, Typography } from "../../types";

const FONT_SIZE_PRESETS = [
  8, 9, 10, 12, 14, 16, 18, 20, 24, 28, 32, 36, 48, 64, 72, 96,
];
const WEIGHTS = [400, 500, 600, 700, 800, 900];

const TYPE_COLLAPSED_KEY = "lumina-type-collapsed";
let _collapsed = storage.getItem(TYPE_COLLAPSED_KEY) === "1";

/** Global type defaults — new layers inherit these (Photoshop-style) */
let _globalType: Typography = loadGlobalTypography();

const RECENT_FONTS_KEY = "lumina:recentFonts";
const MAX_RECENT_FONTS = 5;

/** Recently used fonts (internal names, newest first) */
function loadRecentFonts(): string[] {
  try {
    const raw = storage.getItem(RECENT_FONTS_KEY);
    const arr = raw ? (JSON.parse(raw) as unknown) : [];
    if (!Array.isArray(arr)) return [];
    return arr.filter(function (v): v is string {
      return typeof v === "string";
    });
  } catch {
    return [];
  }
}

function saveRecentFonts(list: string[]): void {
  storage.setItem(
    RECENT_FONTS_KEY,
    JSON.stringify(list.slice(0, MAX_RECENT_FONTS)),
  );
}

/** Internal font name → display family (or the default label) */
function _fontDisplayName(internal: string | null): string {
  if (!internal) return i18n.t("type.defaultFont");
  for (const f of state.fontList || []) {
    if (internalFontName(f.family) === internal) return f.family;
  }
  return internal;
}

/** Internal font name → actual CSS font-family string */
function _fontFamilyCss(internal: string | null): string {
  if (!internal) return "";
  for (const f of state.fontList || []) {
    if (internalFontName(f.family) === internal) return f.family;
  }
  return internal;
}

// Single global document listener (registered once at module load) — closes
// the open font picker on outside click / Escape. Element listeners die with
// each sidebar rebuild; these module-level refs track the live menu.
let _openFontPicker: HTMLElement | null = null;
let _openFontWrap: HTMLElement | null = null;
{
  document.addEventListener("mousedown", function (e) {
    if (!_openFontPicker) return;
    const t = e.target as Node;
    if (_openFontWrap && !_openFontWrap.contains(t)) {
      _openFontPicker.hidden = true;
      _openFontPicker = null;
      _openFontWrap = null;
    }
  });
  document.addEventListener("keydown", function (e) {
    if (e.key === "Escape" && _openFontPicker) {
      _openFontPicker.hidden = true;
      _openFontPicker = null;
      _openFontWrap = null;
    }
  });
}

// Persisted picker geometry — survives sidebar rebuilds and app restarts,
// so the user doesn't have to re-drag/resize after every font pick.
const PICKER_POS_KEY = "lumina:fontPickerPos";
const PICKER_SIZE_KEY = "lumina:fontPickerSize";
let _pickerPos: { x: number; y: number } | null = null;
let _pickerSize: { w: number; h: number } | null = null;
{
  const rawPos = storage.getItem(PICKER_POS_KEY);
  if (rawPos) {
    try {
      const p = JSON.parse(rawPos) as { x?: unknown; y?: unknown };
      if (typeof p.x === "number" && typeof p.y === "number")
        _pickerPos = { x: p.x, y: p.y };
    } catch {
      /* ignore */
    }
  }
  const rawSize = storage.getItem(PICKER_SIZE_KEY);
  if (rawSize) {
    try {
      const s = JSON.parse(rawSize) as { w?: unknown; h?: unknown };
      if (typeof s.w === "number" && typeof s.h === "number")
        _pickerSize = { w: s.w, h: s.h };
    } catch {
      /* ignore */
    }
  }
}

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

    // Row 3: Alignment (full width — direction note removed)
    const row3 = this._grid("minmax(0,1fr)");
    row3.appendChild(
      this._field(i18n.t("type.alignment"), this._alignSegmented()),
    );
    body.appendChild(row3);

    // Row 4: Border — toggle + color well (one field so they align), width
    const row4 = this._grid("minmax(0,1fr) minmax(0,1fr)");
    const borderGroup = document.createElement("div");
    borderGroup.className = "flex items-center gap-1 min-w-0";
    borderGroup.appendChild(this._strokeToggle());
    borderGroup.appendChild(this._strokeColorInput());
    row4.appendChild(this._field(i18n.t("type.strokeColor"), borderGroup));
    row4.appendChild(
      this._field(i18n.t("type.strokeWidth"), this._strokeWidth()),
    );
    body.appendChild(row4);

    // Row 5: Text gradient toggle and colors
    const row5 = this._grid("76px minmax(0,1fr) minmax(0,1fr)");
    row5.appendChild(this._gradientToggle());
    row5.appendChild(this._gradientStartInput());
    row5.appendChild(this._gradientEndInput());
    body.appendChild(row5);

    // Row 6: Rotation stepper + compact Auto-fit on the same row
    const row6 = this._grid("minmax(116px,1fr) 76px");
    row6.appendChild(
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
      layer.typography.fontSize = null; // re-arm auto-fit
      reflowVerticalLayerBbox(layer, page);
      canvas.render();
      history.snapshot();
      typeSection.refresh();
    });
    row6.appendChild(autofitBtn);
    body.appendChild(row6);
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
    if (!layer) {
      const af = host.querySelector<HTMLButtonElement>("#type-autofit");
      if (af) af.disabled = true;
    }
    const editingId = getEditingLayerId();
    const sel = getEditorSelection();
    let t = layer ? layer.typography : _globalType;
    if (layer && editingId === layer.id && sel) {
      t = getStyleAtSelection(layer, sel.start, sel.end);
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
      trig.textContent = _fontDisplayName(t.fontFamily || null);
      trig.style.fontFamily = _fontFamilyCss(t.fontFamily || null);
    }
    set("type-color", t.color);
    set("type-size", t.fontSize === null ? "" : String(t.fontSize));
    set("type-weight", String(t.fontWeight));
    set("type-style", t.fontStyle);
    set("type-stroke-color", t.strokeColor || "#ffffff");
    set("type-stroke-width", String(t.strokeWidth));
    set("type-gradient-start", t.gradientStart || "#111111");
    set("type-gradient-end", t.gradientEnd || "#e94560");
    set("type-rotation", String(Math.round(t.rotation)));

    // Alignment segmented active state
    host
      .querySelectorAll<HTMLButtonElement>("[data-align]")
      .forEach(function (btn) {
        btn.classList.toggle("active", btn.dataset.align === t.align);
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
    const gradientToggle =
      host.querySelector<HTMLButtonElement>("#type-gradient-on");
    if (gradientToggle)
      gradientToggle.classList.toggle("active", !!t.gradientEnabled);
    const gradientStartWell =
      host.querySelector<HTMLInputElement>("#type-gradient-start");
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
    const div = document.createElement("div");
    div.style.display = "grid";
    div.style.gridTemplateColumns = cols;
    div.style.gap = "6px";
    return div;
  },

  _field(labelText: string, control: HTMLElement): HTMLElement {
    const wrap = document.createElement("div");
    wrap.className = "flex flex-col gap-0.5 min-w-0";
    const label = document.createElement("span");
    label.className = "type-field-label";
    label.textContent = labelText;
    wrap.appendChild(label);
    wrap.appendChild(control);
    return wrap;
  },

  /** Font picker — floating draggable panel (Photoshop/Figma style): title
   * bar drag handle, resizable, search + recent fonts, per-font preview.
   * A hidden native select (id type-font) stays as the refresh() sync
   * target. */
  _fontSelect(): HTMLElement {
    const wrap = document.createElement("div");
    wrap.className = "font-picker";

    // Hidden native select — value sync target for refresh()
    const sel = document.createElement("select");
    sel.id = "type-font";
    sel.style.display = "none";
    const defOpt = document.createElement("option");
    defOpt.value = "";
    defOpt.textContent = i18n.t("type.defaultFont");
    sel.appendChild(defOpt);
    (state.fontList || []).forEach(function (f) {
      const opt = document.createElement("option");
      opt.value = internalFontName(f.family);
      opt.textContent = f.family;
      sel.appendChild(opt);
    });
    wrap.appendChild(sel);

    // Trigger button
    const trigger = document.createElement("button");
    trigger.type = "button";
    trigger.id = "type-font-trigger";
    trigger.className = "field-select font-picker-trigger";
    trigger.textContent = _fontDisplayName(sel.value || null);
    trigger.style.fontFamily = _fontFamilyCss(sel.value || null);

    // Floating panel (position:fixed, drag via title bar, resize:both)
    const panel = document.createElement("div");
    panel.className = "font-picker-panel";
    panel.hidden = true;
    // Restore the persisted size (drag position is applied on open())
    if (_pickerSize) {
      panel.style.width = _pickerSize.w + "px";
      panel.style.height = _pickerSize.h + "px";
    }
    // Persist size changes (CSS resize:both handle) as they happen
    const ro = new ResizeObserver(function (entries) {
      if (panel.hidden) return; // display:none reports 0×0
      const r = entries[entries.length - 1].contentRect;
      _pickerSize = { w: Math.round(r.width), h: Math.round(r.height) };
      storage.setItem(PICKER_SIZE_KEY, JSON.stringify(_pickerSize));
    });
    ro.observe(panel);
    const head = document.createElement("div");
    head.className = "font-picker-panel-head";
    const title = document.createElement("span");
    title.className = "font-picker-panel-title";
    title.textContent = i18n.t("type.font");
    const marketBtn = document.createElement("button");
    marketBtn.type = "button";
    marketBtn.className = "font-picker-market-btn";
    marketBtn.innerHTML =
      '<i data-lucide="store" class="w-3 h-3"></i> <span>' +
      i18n.t("fontMarket.shortMarket") +
      "</span>";
    marketBtn.title = i18n.t("fontMarket.title");
    marketBtn.addEventListener("click", function (e) {
      e.stopPropagation();
      close();
      fontMarketModal.open();
    });
    const closeBtn = document.createElement("button");
    closeBtn.type = "button";
    closeBtn.className = "font-picker-close";
    closeBtn.textContent = "✕";
    head.appendChild(title);
    head.appendChild(marketBtn);
    head.appendChild(closeBtn);
    createIcons({ root: head });
    const search = document.createElement("input");
    search.type = "text";
    search.className = "font-picker-search";
    search.placeholder = i18n.t("type.searchFont");
    const list = document.createElement("div");
    list.className = "font-picker-list";
    panel.appendChild(head);
    panel.appendChild(search);
    panel.appendChild(list);
    wrap.appendChild(trigger);
    wrap.appendChild(panel);

    const close = function (): void {
      panel.hidden = true;
      _openFontPicker = null;
      _openFontWrap = null;
    };

    /** Rebuild the item list filtered by the search query */
    const renderList = function (): void {
      const q = search.value.toLowerCase();
      const current = sel.value;
      list.innerHTML = "";

      const item = function (
        value: string,
        label: string,
        family?: string,
      ): void {
        const b = document.createElement("button");
        b.type = "button";
        b.className =
          "font-picker-item" + (value === current ? " selected" : "");
        b.dataset.value = value;
        const sample = document.createElement("span");
        sample.className = "font-picker-sample";
        sample.textContent = "Ag";
        if (family) sample.style.fontFamily = family;
        const name = document.createElement("span");
        name.className = "font-picker-name";
        name.textContent = label;
        if (family) name.style.fontFamily = family;
        b.appendChild(sample);
        b.appendChild(name);
        b.addEventListener("click", function () {
          if (sel.value !== value) {
            sel.value = value;
            trigger.textContent = _fontDisplayName(value || null);
            trigger.style.fontFamily = _fontFamilyCss(value || null);
            typeSection._apply({ fontFamily: value || null });
            if (value) {
              const recents = loadRecentFonts();
              saveRecentFonts(
                [value].concat(
                  recents.filter(function (r) {
                    return r !== value;
                  }),
                ),
              );
            }
          }
          close();
        });
        list.appendChild(b);
      };

      // Default is always first
      item("", i18n.t("type.defaultFont"));

      const fonts = state.fontList || [];
      const byInternal = new Map<string, string>(
        fonts.map(function (f) {
          return [internalFontName(f.family), f.family];
        }),
      );

      if (q === "") {
        const recents = loadRecentFonts()
          .filter(function (r) {
            return byInternal.has(r);
          })
          .slice(0, MAX_RECENT_FONTS);
        if (recents.length > 0) {
          const head = document.createElement("div");
          head.className = "font-picker-head";
          head.textContent = i18n.t("type.recent");
          list.appendChild(head);
          recents.forEach(function (r) {
            const fam = byInternal.get(r) as string;
            item(r, fam, fam);
          });
        }
        if (fonts.length > 0) {
          const head = document.createElement("div");
          head.className = "font-picker-head";
          head.textContent = i18n.t("type.allFonts");
          list.appendChild(head);
        }
        fonts.forEach(function (f) {
          item(internalFontName(f.family), f.family, f.family);
        });
      } else {
        fonts.forEach(function (f) {
          if (f.family.toLowerCase().indexOf(q) !== -1) {
            item(internalFontName(f.family), f.family, f.family);
          }
        });
      }
    };

    const open = function (): void {
      search.value = "";
      renderList();
      panel.hidden = false;
      const pr = panel.getBoundingClientRect();
      if (_pickerPos) {
        // Restore the last position, clamped to the current viewport
        panel.style.left =
          Math.max(
            8,
            Math.min(_pickerPos.x, window.innerWidth - pr.width - 8),
          ) + "px";
        panel.style.top =
          Math.max(
            8,
            Math.min(_pickerPos.y, window.innerHeight - pr.height - 8),
          ) + "px";
      } else {
        // Position below the trigger, then flip/clamp if it would overflow
        const tr = trigger.getBoundingClientRect();
        panel.style.left = tr.left + "px";
        panel.style.top = tr.bottom + 4 + "px";
        const pr2 = panel.getBoundingClientRect();
        if (pr2.bottom > window.innerHeight - 8) {
          panel.style.top = Math.max(8, tr.top - pr2.height - 4) + "px";
        }
        if (pr2.right > window.innerWidth - 8) {
          panel.style.left =
            Math.max(8, window.innerWidth - pr2.width - 8) + "px";
        }
      }
      _openFontPicker = panel;
      _openFontWrap = wrap;
      search.focus();
    };

    // Drag via the title bar (clamped to the window)
    let dragOff = { x: 0, y: 0 };
    head.addEventListener("mousedown", function (e) {
      if ((e.target as HTMLElement).closest(".font-picker-close")) return;
      if (panel.hidden) return;
      e.preventDefault();
      const r = panel.getBoundingClientRect();
      dragOff = { x: e.clientX - r.left, y: e.clientY - r.top };
      document.body.style.userSelect = "none";
      const onMove = function (ev: MouseEvent): void {
        const x = Math.min(
          Math.max(8, ev.clientX - dragOff.x),
          window.innerWidth - 80,
        );
        const y = Math.min(
          Math.max(8, ev.clientY - dragOff.y),
          window.innerHeight - 48,
        );
        panel.style.left = x + "px";
        panel.style.top = y + "px";
      };
      const onUp = function (): void {
        document.removeEventListener("mousemove", onMove);
        document.removeEventListener("mouseup", onUp);
        document.body.style.userSelect = "";
        _pickerPos = {
          x: parseFloat(panel.style.left) || 0,
          y: parseFloat(panel.style.top) || 0,
        };
        storage.setItem(PICKER_POS_KEY, JSON.stringify(_pickerPos));
      };
      document.addEventListener("mousemove", onMove);
      document.addEventListener("mouseup", onUp);
    });

    trigger.addEventListener("click", function () {
      if (panel.hidden) open();
      else close();
    });
    closeBtn.addEventListener("click", close);
    search.addEventListener("input", renderList);
    // Enter in the search box picks the first matching font
    search.addEventListener("keydown", function (e) {
      if (e.key !== "Enter") return;
      const items = Array.from(
        list.querySelectorAll<HTMLButtonElement>(".font-picker-item"),
      );
      const first =
        items.find(function (b) {
          return b.dataset.value !== "";
        }) || items[0];
      if (first) first.click();
    });

    return wrap;
  },
  _colorInput(): HTMLElement {
    const input = document.createElement("input");
    input.type = "color";
    input.id = "type-color";
    input.className = "type-color-well";
    input.value = "#111111";
    input.addEventListener("input", function () {
      typeSection._apply({ color: this.value }, { snapshot: false });
    });
    input.addEventListener("change", function () {
      typeSection._apply({ color: this.value }, { snapshot: true });
    });
    return input;
  },

  _sizeField(): HTMLElement {
    const wrap = document.createElement("div");
    wrap.className = "flex";
    const input = document.createElement("input");
    input.type = "number";
    input.id = "type-size";
    input.className = "field-select w-full min-w-0";
    input.placeholder = i18n.t("type.auto");
    input.min = "4";
    input.max = "300";
    input.addEventListener("change", function () {
      const v = parseFloat(this.value);
      typeSection._apply({
        fontSize: Number.isFinite(v) && v > 0 ? v : null,
      });
    });
    wrap.appendChild(input);

    const btn = document.createElement("button");
    btn.className = "type-size-btn";
    btn.innerHTML = "▾";
    btn.title = i18n.t("type.presets");
    btn.addEventListener("click", function () {
      const existing = document.getElementById("type-size-presets");
      if (existing) {
        existing.remove();
        return;
      }
      const menu = document.createElement("div");
      menu.id = "type-size-presets";
      menu.className = "type-size-menu";
      // Auto-fit option (reset to null = fit to box)
      const autoItem = document.createElement("button");
      autoItem.className = "type-size-item";
      autoItem.textContent = i18n.t("type.auto");
      autoItem.style.fontStyle = "italic";
      autoItem.addEventListener("click", function () {
        input.value = "";
        typeSection._apply({ fontSize: null });
        menu.remove();
      });
      menu.appendChild(autoItem);
      FONT_SIZE_PRESETS.forEach(function (s) {
        const item = document.createElement("button");
        item.className = "type-size-item";
        item.textContent = String(s);
        item.addEventListener("click", function () {
          input.value = String(s);
          typeSection._apply({ fontSize: s });
          menu.remove();
        });
        menu.appendChild(item);
      });
      wrap.appendChild(menu);
    });
    wrap.appendChild(btn);
    return wrap;
  },

  _weightSelect(): HTMLElement {
    const sel = document.createElement("select");
    sel.id = "type-weight";
    sel.className = "field-select";
    WEIGHTS.forEach(function (w) {
      const opt = document.createElement("option");
      opt.value = String(w);
      opt.textContent = String(w);
      sel.appendChild(opt);
    });
    sel.addEventListener("change", function () {
      typeSection._apply({ fontWeight: parseInt(this.value, 10) });
    });
    return sel;
  },

  _styleSelect(): HTMLElement {
    const sel = document.createElement("select");
    sel.id = "type-style";
    sel.className = "field-select";
    for (const [value, key] of [
      ["normal", "type.styles.normal"],
      ["italic", "type.styles.italic"],
    ] as const) {
      const opt = document.createElement("option");
      opt.value = value;
      opt.textContent = i18n.t(key);
      sel.appendChild(opt);
    }
    sel.addEventListener("change", function () {
      typeSection._apply({
        fontStyle: this.value as Typography["fontStyle"],
      });
    });
    return sel;
  },

  _alignSegmented(): HTMLElement {
    const wrap = document.createElement("div");
    wrap.className = "type-align-seg";
    for (const [value, icon] of [
      ["left", "align-left"],
      ["center", "align-center"],
      ["right", "align-right"],
    ] as const) {
      const btn = document.createElement("button");
      btn.dataset.align = value;
      btn.className = "type-align-btn";
      btn.innerHTML = '<i data-lucide="' + icon + '"></i>';
      btn.addEventListener("click", function () {
        typeSection._apply({ align: value });
      });
      wrap.appendChild(btn);
    }
    return wrap;
  },

  /** Border on/off toggle — works on the selected layer, or the global
   * default when nothing is selected. */
  _strokeToggle(): HTMLElement {
    const toggle = document.createElement("button");
    toggle.id = "type-stroke-on";
    toggle.className = "type-align-btn type-square-toggle";
    toggle.innerHTML = '<i data-lucide="square"></i>';
    toggle.title = i18n.t("type.strokeColor");
    toggle.addEventListener("click", function () {
      if (typeSection._strokeActive()) {
        typeSection._apply({ strokeColor: null, strokeWidth: 0 });
      } else {
        typeSection._apply({
          strokeColor: typeSection._currentStrokeColor(),
          strokeWidth: Math.max(1, typeSection._currentStrokeWidth()),
        });
      }
    });
    return toggle;
  },

  _strokeColorInput(): HTMLElement {
    const input = document.createElement("input");
    input.type = "color";
    input.id = "type-stroke-color";
    input.className = "type-color-well type-color-well-flex";
    input.value = "#ffffff";
    input.addEventListener("input", function () {
      typeSection._apply(
        {
          strokeColor: this.value,
          strokeWidth: Math.max(1, typeSection._currentStrokeWidth()),
        },
        { snapshot: false },
      );
    });
    input.addEventListener("change", function () {
      typeSection._apply(
        {
          strokeColor: this.value,
          strokeWidth: Math.max(1, typeSection._currentStrokeWidth()),
        },
        { snapshot: true },
      );
    });
    return input;
  },

  _strokeActive(): boolean {
    const page: Page | null = state.getActivePage();
    const layer = selectedTextLayer(page);
    const t = layer ? layer.typography : _globalType;
    return !!t.strokeColor && t.strokeWidth > 0;
  },

  _strokeWidth(): HTMLElement {
    const minus = document.createElement("button");
    minus.className = "type-step-btn";
    minus.textContent = "−";
    const num = document.createElement("input");
    num.type = "number";
    num.id = "type-stroke-width";
    num.className = "field-select type-width-num";
    num.min = "0";
    num.max = "20";
    num.step = "1";
    const plus = document.createElement("button");
    plus.className = "type-step-btn";
    plus.textContent = "+";
    minus.addEventListener("click", function () {
      num.value = String(Math.max(0, parseFloat(num.value || "0") - 1));
      num.dispatchEvent(new Event("change"));
    });
    plus.addEventListener("click", function () {
      num.value = String(parseFloat(num.value || "0") + 1);
      num.dispatchEvent(new Event("change"));
    });
    num.addEventListener("change", function () {
      const v = Math.max(0, parseFloat(this.value || "0"));
      typeSection._apply({
        strokeWidth: v,
        strokeColor: v > 0 ? typeSection._currentStrokeColor() : null,
      });
    });
    const wrap = document.createElement("div");
    wrap.className = "flex items-center gap-1 type-stepper type-stepper-w";
    wrap.appendChild(minus);
    wrap.appendChild(num);
    wrap.appendChild(plus);
    return wrap;
  },

  _currentStrokeWidth(): number {
    const el = document.getElementById("type-stroke-width") as HTMLInputElement;
    return el ? parseFloat(el.value || "0") : 4;
  },

  _gradientToggle(): HTMLElement {
    const wrap = document.createElement("div");
    wrap.className = "flex flex-col gap-0.5";
    const label = document.createElement("span");
    label.className = "type-field-label";
    label.textContent = i18n.t("type.gradient");
    const button = document.createElement("button");
    button.id = "type-gradient-on";
    button.type = "button";
    button.className = "type-align-btn type-square-toggle";
    button.innerHTML = '<i data-lucide="blend"></i>';
    button.title = i18n.t("type.gradient");
    button.addEventListener("click", function () {
      const page: Page | null = state.getActivePage();
      const layer = selectedTextLayer(page);
      const current = layer ? layer.typography : _globalType;
      typeSection._apply({ gradientEnabled: !current.gradientEnabled });
    });
    wrap.appendChild(label);
    wrap.appendChild(button);
    return wrap;
  },

  _gradientStartInput(): HTMLElement {
    const input = document.createElement("input");
    input.type = "color";
    input.id = "type-gradient-start";
    input.className = "type-color-well";
    input.title = i18n.t("type.gradientStart");
    input.addEventListener("input", function () {
      typeSection._apply(
        { gradientEnabled: true, gradientStart: this.value },
        { snapshot: false },
      );
    });
    input.addEventListener("change", function () {
      typeSection._apply(
        { gradientEnabled: true, gradientStart: this.value },
        { snapshot: true },
      );
    });
    return this._field(i18n.t("type.gradientStart"), input);
  },

  _gradientEndInput(): HTMLElement {
    const input = document.createElement("input");
    input.type = "color";
    input.id = "type-gradient-end";
    input.className = "type-color-well";
    input.title = i18n.t("type.gradientEnd");
    input.addEventListener("input", function () {
      typeSection._apply(
        { gradientEnabled: true, gradientEnd: this.value },
        { snapshot: false },
      );
    });
    input.addEventListener("change", function () {
      typeSection._apply(
        { gradientEnabled: true, gradientEnd: this.value },
        { snapshot: true },
      );
    });
    return this._field(i18n.t("type.gradientEnd"), input);
  },

  _rotationField(): HTMLElement {
    const wrap = document.createElement("div");
    wrap.className = "flex items-center gap-1 type-stepper type-stepper-r";
    const minus = document.createElement("button");
    minus.className = "type-step-btn";
    minus.textContent = "−";
    const num = document.createElement("input");
    num.type = "number";
    num.id = "type-rotation";
    num.className = "field-select type-width-num";
    num.min = "-45";
    num.max = "45";
    num.step = "1";
    num.value = "0";
    const plus = document.createElement("button");
    plus.className = "type-step-btn";
    plus.textContent = "+";
    const reset = document.createElement("button");
    reset.id = "type-rotation-reset";
    reset.className = "type-step-btn";
    reset.textContent = "↺";
    reset.title = i18n.t("type.rotationReset");
    const commit = function (): void {
      const v = Math.max(-45, Math.min(45, parseFloat(num.value || "0")));
      typeSection._apply({ rotation: Number.isFinite(v) ? v : 0 });
    };
    minus.addEventListener("click", function () {
      num.value = String(Math.max(-45, parseFloat(num.value || "0") - 1));
      commit();
    });
    plus.addEventListener("click", function () {
      num.value = String(Math.min(45, parseFloat(num.value || "0") + 1));
      commit();
    });
    reset.addEventListener("click", function () {
      num.value = "0";
      commit();
    });
    num.addEventListener("change", commit);
    wrap.appendChild(minus);
    wrap.appendChild(num);
    wrap.appendChild(plus);
    wrap.appendChild(reset);
    return wrap;
  },

  _currentStrokeColor(): string | null {
    const el = document.getElementById("type-stroke-color") as HTMLInputElement;
    return el ? el.value : "#ffffff";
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
      const lay = page
        ? page.layers.find((l) => l.id === editingId)
        : null;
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
