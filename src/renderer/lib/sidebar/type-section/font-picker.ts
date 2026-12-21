import * as storage from "../../storage";
import { state } from "../../state";
import * as i18n from "../../i18n";
import { createIcons } from "../../ui/icons";
import { internalFontName } from "../../utils/font-loader";
import { fontMarketModal } from "../../font-market/modal";
import { closeEffectsPopovers } from "./effects";
import type { Typography } from "../../../types";

type FontPickerOptions = { apply: (patch: Partial<Typography>) => void };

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
function fontDisplayName(internal: string | null): string {
  if (!internal) return i18n.t("type.defaultFont");
  for (const f of state.fontList || []) {
    if (internalFontName(f.family) === internal) return f.family;
  }
  return internal;
}

/** Internal font name → actual CSS font-family string */
function fontFamilyCss(internal: string | null): string {
  if (!internal) return "";
  for (const f of state.fontList || []) {
    if (internalFontName(f.family) === internal) return f.family;
  }
  return internal;
}

// Single global document listener (registered once at module load) — closes
// the open font picker on outside click / Escape. Element listeners die with
// each sidebar rebuild; these module-level refs track the live menu.
let openFontPicker: HTMLElement | null = null;
let openFontWrap: HTMLElement | null = null;
{
  document.addEventListener("mousedown", function (e) {
    const t = e.target as Node;
    if (
      openFontPicker &&
      openFontWrap &&
      !openFontWrap.contains(t) &&
      !openFontPicker.contains(t)
    ) {
      openFontPicker.hidden = true;
      openFontPicker = null;
      openFontWrap = null;
    }
  });
  document.addEventListener("keydown", function (e) {
    if (e.key === "Escape") {
      if (openFontPicker) {
        openFontPicker.hidden = true;
        openFontPicker = null;
        openFontWrap = null;
      }
      closeEffectsPopovers();
    }
  });
}

// Persisted picker geometry — survives sidebar rebuilds and app restarts,
// so the user doesn't have to re-drag/resize after every font pick.
const PICKER_POS_KEY = "lumina:fontPickerPos";
const PICKER_SIZE_KEY = "lumina:fontPickerSize";
let pickerPos: { x: number; y: number } | null = null;
let pickerSize: { w: number; h: number } | null = null;
{
  const rawPos = storage.getItem(PICKER_POS_KEY);
  if (rawPos) {
    try {
      const p = JSON.parse(rawPos) as { x?: unknown; y?: unknown };
      if (typeof p.x === "number" && typeof p.y === "number")
        pickerPos = { x: p.x, y: p.y };
    } catch {
      /* ignore */
    }
  }
  const rawSize = storage.getItem(PICKER_SIZE_KEY);
  if (rawSize) {
    try {
      const s = JSON.parse(rawSize) as { w?: unknown; h?: unknown };
      if (typeof s.w === "number" && typeof s.h === "number")
        pickerSize = { w: s.w, h: s.h };
    } catch {
      /* ignore */
    }
  }
}

export function createFontPicker(options: FontPickerOptions) {
  const { apply } = options;
  const closeFontPicker = (): void => {
    if (openFontPicker) openFontPicker.hidden = true;
    openFontPicker = null;
    openFontWrap = null;
  };
  return {
    fontDisplayName,
    fontFamilyCss,
    close: closeFontPicker,
    fontSelect(): HTMLElement {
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
      trigger.textContent = fontDisplayName(sel.value || null);
      trigger.style.fontFamily = fontFamilyCss(sel.value || null);

      // Floating panel (position:fixed, drag via title bar, resize:both)
      const panel = document.createElement("div");
      panel.className = "font-picker-panel";
      panel.hidden = true;
      // Restore the persisted size (drag position is applied on open())
      if (pickerSize) {
        panel.style.width = pickerSize.w + "px";
        panel.style.height = pickerSize.h + "px";
      }
      const saveSize = (): void => {
        if (panel.hidden) return;
        const rect = panel.getBoundingClientRect();
        pickerSize = { w: Math.round(rect.width), h: Math.round(rect.height) };
        storage.setItem(PICKER_SIZE_KEY, JSON.stringify(pickerSize));
      };
      panel.addEventListener("mouseup", saveSize);
      panel.addEventListener("touchend", saveSize);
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
        openFontPicker = null;
        openFontWrap = null;
      };

      let listInitialized = false;
      const syncSelectOptions = function (current: string): void {
        sel.innerHTML = "";
        sel.appendChild(defOpt);
        (state.fontList || []).forEach(function (f) {
          const opt = document.createElement("option");
          opt.value = internalFontName(f.family);
          opt.textContent = f.family;
          sel.appendChild(opt);
        });
        sel.value = current;
      };
      /** Build font rows once per open, then filter existing rows while typing. */
      const renderList = function (): void {
        const q = search.value.toLowerCase();
        const current = sel.value;
        if (listInitialized) {
          list.querySelectorAll<HTMLElement>(".font-picker-head").forEach((headEl) => {
            headEl.hidden = q !== "";
          });
          list.querySelectorAll<HTMLButtonElement>(".font-picker-item").forEach((button) => {
            const isRecent = button.dataset.section === "recent";
            const matches =
              button.dataset.value === "" ||
              (!(q !== "" && isRecent) &&
                Boolean(
                  button
                    .querySelector(".font-picker-name")
                    ?.textContent?.toLowerCase()
                    .includes(q),
                ));
            button.hidden = !matches;
            button.classList.toggle("selected", button.dataset.value === current);
          });
          return;
        }
        listInitialized = true;
        syncSelectOptions(current);
        list.innerHTML = "";

        const item = function (
          value: string,
          label: string,
          family?: string,
          section?: "recent",
        ): void {
          const b = document.createElement("button");
          b.type = "button";
          b.className =
            "font-picker-item" + (value === current ? " selected" : "");
          b.dataset.value = value;
          if (section) b.dataset.section = section;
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
              trigger.textContent = fontDisplayName(value || null);
              trigger.style.fontFamily = fontFamilyCss(value || null);
              apply({ fontFamily: value || null });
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
              item(r, fam, fam, "recent");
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
        listInitialized = false;
        renderList();
        panel.hidden = false;
        const pr = panel.getBoundingClientRect();
        if (pickerPos) {
          // Restore the last position, clamped to the current viewport
          panel.style.left =
            Math.max(
              8,
              Math.min(pickerPos.x, window.innerWidth - pr.width - 8),
            ) + "px";
          panel.style.top =
            Math.max(
              8,
              Math.min(pickerPos.y, window.innerHeight - pr.height - 8),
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
        openFontPicker = panel;
        openFontWrap = wrap;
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
          pickerPos = {
            x: parseFloat(panel.style.left) || 0,
            y: parseFloat(panel.style.top) || 0,
          };
          storage.setItem(PICKER_POS_KEY, JSON.stringify(pickerPos));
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
        ).filter((b) => !b.hidden);
        const first =
          items.find(function (b) {
            return b.dataset.value !== "";
          }) || items[0];
        if (first) first.click();
      });

      return wrap;
    },
  };
}
