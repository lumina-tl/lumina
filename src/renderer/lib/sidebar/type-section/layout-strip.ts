import * as storage from "../../storage";
import * as i18n from "../../i18n";
import { createIcons } from "../../ui/icons";
import { state } from "../../state";
import { canvas } from "../../canvas/index";
import { history } from "../../history";
import { getEditingLayerId } from "../../canvas/tools/text/shared";
import { CJK_RE, fitTextToBox, getTextWrapWidth, measureLineWidth, usesBubbleWrap, wordWrap } from "../../canvas/tools/text/font-fit";
import { invalidateLayout, layoutVariants, type LayoutResult } from "../../canvas/tools/text/layout";
import { setLayoutPreview } from "../../canvas/tools/text/layout-preview";
import type { PageLayer } from "../../../types";

const KEY = "lumina-type-layout-collapsed";
let collapsed = storage.getItem(KEY) === "1";
let pageIndex = 0;
let cycleIndex = 0;
let selectedId: string | null = null;
let candidates: LayoutResult[] = [];
let activeLayer: PageLayer | null = null;
const selection = () => {
  const page = state.getActivePage();
  const ids = page?._selectedLayerIds?.length ? page._selectedLayerIds : page?._selectedLayerId ? [page._selectedLayerId] : [];
  const layer = ids.length === 1 ? page?.layers.find((item) => item.id === ids[0]) : undefined;
  if (!page || !layer || layer.locked || (layer.type !== "text-free" && layer.type !== "text-dialogue")) return null;
  const text = layer.translation || layer.source || "";
  if (!text || !usesBubbleWrap(layer) || (CJK_RE.test(text) && !/\s/.test(text)) || getEditingLayerId() === layer.id) return null;
  return { page, layer, text };
};

export function cycleLayout(direction: number): void {
  const chosen = selection();
  if (!chosen) return;
  if (selectedId !== chosen.layer.id) { selectedId = chosen.layer.id; pageIndex = 0; cycleIndex = 0; }
  if (!candidates.length) refreshLayoutStrip();
  if (!candidates.length) return;
  cycleIndex = (cycleIndex + direction + candidates.length) % candidates.length;
  pageIndex = Math.floor(cycleIndex / 3);
  refreshLayoutStrip();
  apply(candidates[cycleIndex]);
}

function apply(result: LayoutResult): void {
  const chosen = selection();
  if (!chosen) return;
  const layer = chosen.layer;
  setLayoutPreview(layer.id, null);
  const auto = candidates[0];
  if (layer.layoutVersion !== 2 && result === auto) return;
  if (result.lines.join("\n") === auto.lines.join("\n") && result.fontSize === auto.fontSize) invalidateLayout(layer);
  else { layer.layoutVersion = 2; layer.layoutLines = [...result.lines]; layer.typography.fontSize = result.fontSize; }
  canvas.render();
  history.snapshot();
  refreshLayoutStrip();
}

function syncLayoutSectionHeight(root: HTMLElement): void {
  const typeHost = root.closest<HTMLElement>("#type-section");
  const scroll = typeHost?.parentElement;
  if (!typeHost || !scroll) return;
  const stripHeight = !root.hidden && !collapsed ? root.getBoundingClientRect().height : 0;
  const storedBase = Number(typeHost.dataset.baseHeight);
  const base = storedBase || Math.max(72, typeHost.offsetHeight - stripHeight);
  if (typeHost.classList.contains("type-collapsed")) return;
  const extra = stripHeight;
  const max = Math.max(72, scroll.clientHeight - 48);
  const height = Math.min(max, base + extra);
  typeHost.dataset.layoutExtraHeight = String(height - base);
  typeHost.style.maxHeight = `${height}px`;
  typeHost.style.height = `${height}px`;
}

function refreshLayoutStrip(): void {
  const root = document.querySelector<HTMLElement>(".layout-strip");
  if (!root) return;
  const chosen = selection();
  root.hidden = !chosen;
  root.classList.toggle("collapsed", collapsed);
  syncLayoutSectionHeight(root);
  const toggle = root.querySelector<HTMLElement>(".layout-strip-toggle");
  const chevron = toggle?.querySelector<HTMLElement>("svg, i");
  if (toggle && chevron) {
    const icon = document.createElement("i");
    icon.dataset.lucide = collapsed ? "chevron-right" : "chevron-down";
    chevron.replaceWith(icon);
    createIcons({ root: toggle });
  }
  if (!chosen) { setLayoutPreview(activeLayer?.id ?? "", null); candidates = []; activeLayer = null; return; }
  if (selectedId !== chosen.layer.id) { selectedId = chosen.layer.id; pageIndex = 0; cycleIndex = 0; }
  if (activeLayer && activeLayer.id !== chosen.layer.id) setLayoutPreview(activeLayer.id, null);
  activeLayer = chosen.layer;
  const input = { text: chosen.text, boxWidth: chosen.layer.bbox.w, boxHeight: chosen.layer.bbox.h, typography: chosen.layer.typography, spans: chosen.layer.spans, wrapWidth: chosen.layer.wrapWidth ?? getTextWrapWidth(chosen.layer.bbox.w, chosen.layer.bbox.h, chosen.text, true), fixedSize: chosen.layer.autoFit ? null : chosen.layer.typography.fontSize, usesBubbleWrap: true };
  candidates = layoutVariants(input, measureLineWidth);
  if (chosen.layer.layoutVersion !== 2 && candidates.length) {
    const currentSize = chosen.layer.typography.fontSize ?? fitTextToBox(chosen.text, chosen.layer.bbox.w, chosen.layer.bbox.h, chosen.layer.typography).fontSize;
    const currentLines = chosen.layer.layoutLines ?? wordWrap(chosen.text, currentSize, chosen.layer.typography, input.wrapWidth!);
    candidates[0] = { ...candidates[0], fontSize: currentSize, lines: currentLines };
  }
  cycleIndex = Math.min(cycleIndex, candidates.length - 1);
  const renderedLines = chosen.layer.layoutLines ?? candidates[0]?.lines;
  const renderedSize = chosen.layer.typography.fontSize ?? candidates[0]?.fontSize;
  const activeIndex = chosen.layer.layoutVersion === 2
    ? candidates.findIndex((result) =>
      JSON.stringify(renderedLines) === JSON.stringify(result.lines) && renderedSize === result.fontSize)
    : 0;
  const grid = root.querySelector<HTMLElement>(".layout-strip-grid");
  const pager = root.querySelector<HTMLElement>(".layout-strip-pager");
  const counter = root.querySelector<HTMLElement>(".layout-strip-count");
  if (!grid || !pager || !counter) return;
  grid.replaceChildren();
  const pageSize = 3;
  const totalPages = Math.max(1, Math.ceil(candidates.length / pageSize));
  pageIndex = Math.min(pageIndex, totalPages - 1);
  pager.hidden = totalPages <= 1;
  counter.textContent = `${pageIndex + 1}/${totalPages}`;
  for (const [i, result] of candidates.slice(pageIndex * pageSize, (pageIndex + 1) * pageSize).entries()) {
    const index = pageIndex * pageSize + i;
    const button = document.createElement("button");
    button.type = "button"; button.className = "layout-thumb";
    const isCurrent = chosen.layer.layoutVersion !== 2 && index === 0;
    const isAuto = index === 0 && !isCurrent;
    button.classList.toggle("active", index === activeIndex);
    const tag = document.createElement("span"); tag.className = "layout-thumb-tag"; tag.textContent = isCurrent ? i18n.t("type.layoutCurrent") : isAuto ? i18n.t("type.layoutAuto") : ""; button.appendChild(tag);
    const preview = document.createElement("span"); preview.className = "layout-thumb-text"; preview.textContent = (isCurrent ? (chosen.layer.layoutLines ?? result.lines) : result.lines).join("\n");
    preview.style.fontFamily = chosen.layer.typography.fontFamily || "Arial, sans-serif"; preview.style.fontWeight = String(chosen.layer.typography.fontWeight); preview.style.fontStyle = chosen.layer.typography.fontStyle; preview.style.color = "#e4e4e7";
    const measure = document.createElement("canvas").getContext("2d");
    let blockW = 1;
    if (measure) { measure.font = `${chosen.layer.typography.fontStyle} ${chosen.layer.typography.fontWeight} ${result.fontSize}px ${chosen.layer.typography.fontFamily || "Arial, sans-serif"}`; blockW = Math.max(1, ...result.lines.map((line) => measure.measureText(line).width)); }
    const blockH = result.lines.length * result.fontSize * 1.1;
    const scale = Math.min(1, 46 / blockW, 58 / blockH);
    preview.style.fontSize = `${result.fontSize * scale}px`;
    button.appendChild(preview);
    button.title = `${chosen.layer.name || chosen.text}, ${result.lines.length} lines, ${result.fontSize} px`;
    button.setAttribute("aria-label", button.title);
    button.addEventListener("mouseenter", () => { if (!isCurrent) { setLayoutPreview(chosen.layer.id, result); canvas.render(); } });
    button.addEventListener("focus", () => { if (!isCurrent) { setLayoutPreview(chosen.layer.id, result); canvas.render(); } });
    button.addEventListener("mouseleave", () => { if (!button.matches(":focus")) { setLayoutPreview(chosen.layer.id, null); canvas.render(); } });
    button.addEventListener("blur", () => { setLayoutPreview(chosen.layer.id, null); canvas.render(); });
    button.addEventListener("click", () => { if (!isCurrent) apply(result); });
    grid.appendChild(button);
  }
}

export function createLayoutStrip(): HTMLElement {
  if (activeLayer) setLayoutPreview(activeLayer.id, null);
  activeLayer = null;
  const root = document.createElement("section"); root.className = "layout-strip";
  const head = document.createElement("div"); head.className = "layout-strip-head";
  const toggle = document.createElement("button"); toggle.type = "button"; toggle.className = "layout-strip-toggle";
  const icon = document.createElement("i"); icon.dataset.lucide = collapsed ? "chevron-right" : "chevron-down"; toggle.append(icon, document.createTextNode(i18n.t("type.layout")));
  toggle.addEventListener("click", () => { collapsed = !collapsed; storage.setItem(KEY, collapsed ? "1" : "0"); refreshLayoutStrip(); });
  const pager = document.createElement("div"); pager.className = "layout-strip-pager";
  for (const [step, name] of [[-1, "chevron-left"], [1, "chevron-right"]] as const) { const button = document.createElement("button"); button.type = "button"; button.className = "type-step-btn"; const glyph = document.createElement("i"); glyph.dataset.lucide = name; button.appendChild(glyph); button.addEventListener("click", () => { const pageCount = Math.max(1, Math.ceil(candidates.length / 3)); pageIndex = (pageIndex + step + pageCount) % pageCount; refreshLayoutStrip(); }); pager.appendChild(button); }
  const counter = document.createElement("span"); counter.className = "layout-strip-count"; pager.appendChild(counter);
  head.append(toggle, pager);
  const grid = document.createElement("div"); grid.className = "layout-strip-grid";
  root.append(head, grid);
  root.addEventListener("mouseleave", () => { if (activeLayer) { setLayoutPreview(activeLayer.id, null); canvas.render(); } });
  root.dataset.refresh = "layout-strip";
  root.addEventListener("focusin", () => undefined);
  root.addEventListener("keydown", (event) => { if (event.key === "[" || event.key === "]") event.stopPropagation(); });
  root.classList.toggle("collapsed", collapsed);
  createIcons({ root });
  return root;
}

export { refreshLayoutStrip };
