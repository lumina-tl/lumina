/** Layer list panel — rows from unified PageLayer model with editors. */
import * as i18n from "../i18n";
import { canvas } from "../canvas/index";
import { state } from "../state";
import { translate } from "../pipeline/translate";
import { history } from "../history";
import { markDirty } from "../project/dirty";
import { ui } from "../ui";
import { contextMenu, type MenuItem } from "../ui/context-menu";
import { sidebar } from "./index";
import type { Page, PageLayer } from "../../types";
import { esc } from "./_esc";
import { getStrokeDashArray, nodesToSvgPath } from "../canvas/tools/pen/path-math";
import { adjustImagePixels, imageFlips } from "../canvas/image-adjustments";

export function createLayerSelectionScroller() {
  let previousPage: Page | null = null;
  let previousSelection = "";
  return (list: HTMLElement, page: Page | null, tab: "layers" | "masks"): void => {
    const activeId = page?._selectedLayerId ?? null;
    const ids = page?._selectedLayerIds?.length ? page._selectedLayerIds : activeId ? [activeId] : [];
    const origin = page?._selectedFromDetection ? "detection" : page?._selectedFromSidebar ? "sidebar" : "canvas";
    const selection = JSON.stringify([activeId, [...ids].sort(), origin]);
    const changed = page !== previousPage || selection !== previousSelection;
    previousPage = page;
    previousSelection = selection;
    if (!changed || !activeId || origin !== "canvas" || tab !== "layers") return;

    const row = Array.from(list.querySelectorAll<HTMLElement>(".layer-row[data-layer-id]"))
      .find((item) => item.dataset.layerId === activeId);
    if (!row) return;
    const viewport = list.getBoundingClientRect();
    const bounds = row.getBoundingClientRect();
    const top = viewport.top + list.clientTop;
    const bottom = top + list.clientHeight;
    if (bounds.top < top) list.scrollTop += bounds.top - top;
    else if (bounds.bottom > bottom) list.scrollTop += bounds.bottom - bottom;
  };
}

const KIND_KEYS: Record<PageLayer["type"], string> = {
  "text-dialogue": "layers.kindDialogue",
  "text-free": "layers.kindFree",
  cleanup: "layers.kindCleanup",
  image: "layers.kindImage",
  shape: "layers.kindShape",
};

// Active editor tab per selected layer id ("source" | "translation"), kept
// across sidebar re-renders while the row stays selected. Collapsed rows are
// pruned in wireEvents. Without this the default (content-derived) would
// re-apply after every blur commit and yank the user between tabs while
// typing.
const _editorTabs: Record<string, "source" | "translation"> = {};

function imageFileUrl(path: string): string {
  let normalized = path.replace(/\\/g, "/");
  if (!normalized.startsWith("/")) normalized = "/" + normalized;
  return "file://" + encodeURI(normalized).replace(/#/g, "%23").replace(/\?/g, "%3F");
}

async function relinkImageLayer(id: string): Promise<void> {
  const page = state.getActivePage();
  const layer = page?.layers.find((item) => item.id === id);
  if (!page || layer?.type !== "image" || !layer.imageMissing) return;

  let imagePath: string | null;
  try {
    imagePath = await window.lumina.importImage();
  } catch {
    ui.toast(i18n.t("layers.relinkImageFailed"), "error");
    return;
  }
  if (!imagePath) return;

  const image = new Image();
  image.onload = () => {
    if (!image.naturalWidth || !image.naturalHeight) {
      ui.toast(i18n.t("layers.relinkImageFailed"), "error");
      return;
    }
    const imageCanvas = document.createElement("canvas");
    imageCanvas.width = image.naturalWidth;
    imageCanvas.height = image.naturalHeight;
    const context = imageCanvas.getContext("2d");
    if (!context) {
      ui.toast(i18n.t("layers.relinkImageFailed"), "error");
      return;
    }
    context.drawImage(image, 0, 0);
    layer.imagePath = imagePath;
    layer.imageCanvas = imageCanvas;
    layer.imageMissing = false;
    markDirty();
    history.snapshot();
    canvas.render();
    sidebar.render();
  };
  image.onerror = () => ui.toast(i18n.t("layers.relinkImageFailed"), "error");
  image.src = imageFileUrl(imagePath);
}

function renameLayer(id: string, row: HTMLElement): void {
  const layer = state.getActivePage()?.layers.find((item) => item.id === id);
  const label = row.querySelector<HTMLElement>(".layer-name");
  if (!layer || !label || row.querySelector(".layer-name-input")) return;

  const input = document.createElement("input");
  input.type = "text";
  input.className = "layer-name-input";
  input.maxLength = 80;
  input.value = layer.name || "";
  input.setAttribute("aria-label", i18n.t("layers.rename"));
  label.replaceWith(input);
  input.focus();
  input.select();

  let finished = false;
  const finish = (save: boolean) => {
    if (finished) return;
    finished = true;
    const current = state.getActivePage()?.layers.find((item) => item.id === id);
    if (save && current) {
      const name = input.value.trim();
      if (name) current.name = name;
      else delete current.name;
      markDirty();
      history.snapshot();
      canvas.render();
    }
    sidebar.render();
  };
  input.addEventListener("keydown", (event) => {
    event.stopPropagation();
    if (event.key === "Enter") {
      event.preventDefault();
      finish(true);
    } else if (event.key === "Escape") {
      event.preventDefault();
      finish(false);
    }
  });
  input.addEventListener("blur", () => finish(true));
}

function editorTabFor(layer: PageLayer): "source" | "translation" {
  return (
    _editorTabs[layer.id] ||
    ((layer.translation || "").trim() ? "translation" : "source")
  );
}

function editorTabButton(
  which: "source" | "translation",
  active: "source" | "translation",
  hasContent: boolean,
): string {
  return (
    '<button type="button" class="layer-editor-tab' +
    (active === which ? " active" : "") +
    '" data-tab="' +
    which +
    '">' +
    "<span>" +
    esc(i18n.t(which === "source" ? "layers.source" : "layers.translation")) +
    "</span>" +
    (hasContent ? '<span class="le-tab-dot"></span>' : "") +
    "</button>"
  );
}

// Content dots sit on INACTIVE tabs that hold text — a silent cue that the
// hidden field is filled (the active tab's content is already visible).
function syncEditorTabs(
  row: HTMLElement,
  active: "source" | "translation",
  layer: PageLayer,
): void {
  row
    .querySelectorAll<HTMLButtonElement>(".layer-editor-tab")
    .forEach(function (b) {
      const which = b.getAttribute("data-tab") as "source" | "translation";
      b.classList.toggle("active", which === active);
      const filled =
        which === "source"
          ? !!(layer.source || "").trim()
          : !!(layer.translation || "").trim();
      const show = filled && which !== active;
      const dot = b.querySelector(".le-tab-dot");
      if (show && !dot) {
        const d = document.createElement("span");
        d.className = "le-tab-dot";
        b.appendChild(d);
      } else if (!show && dot) {
        dot.remove();
      }
    });
}

function layerName(layer: PageLayer): string {
  if (layer.name) return layer.name;
  if (layer.type === "image") {
    return layer.name || i18n.t("layers.kindImage");
  }
  if (layer.type === "shape") {
    return layer.name || i18n.t("layers.kindShape");
  }
  const text = layer.translation || layer.source || "";
  const trimmed = text.trim();
  if (!trimmed) return i18n.t("layers.untitled");
  return trimmed.length > 30 ? trimmed.slice(0, 30) + "…" : trimmed;
}

export function layerListHTML(page: Page | null): string {
  if (!page) return "";

  let html = "";
  page.layers.forEach(function (layer, i) {
    html += layerRowHTML(page, layer, i);
  });

  // Virtual rows (NOT part of page.layers — that array maps 1:1 to
  // textDetections): group toggles and the Background row = the imported page image.
  const dialogueCount = page.layers.filter(
    (layer) => layer.type === "text-dialogue",
  ).length;
  if (dialogueCount > 0) {
    html += virtualRowHTML(
      "dialogues",
      i18n.t("layers.dialogueGroup"),
      i18n.t("layers.dialogueGroupCount", { count: dialogueCount }),
      page.layers.some(
        (layer) => layer.type === "text-dialogue" && layer.visible,
      ),
    );
  }
  if (page.inpaintMasks.length > 0) {
    html += virtualRowHTML(
      "mask",
      i18n.t("layers.mask"),
      i18n.t("layers.maskCount", { count: page.inpaintMasks.length }),
      page.inpaintMasks.some((m) => m.visible),
    );
  }
  html += virtualRowHTML(
    "background",
    i18n.t("layers.background"),
    page.fileName,
    page.backgroundVisible !== false,
  );

  if (!html)
    return (
      '<div class="field-readonly">' + i18n.t("sidebar.noDetections") + "</div>"
    );
  return html;
}

const THUMB_SIZE = 32;

export function renderLayerThumbnails(host: HTMLElement, page: Page | null, layerId?: string): void {
  if (!page) return;
  host.querySelectorAll<HTMLElement>(".layer-thumbnail").forEach((slot) => {
    const id = slot.closest<HTMLElement>("[data-layer-id]")?.dataset.layerId;
    if (layerId !== undefined && id !== layerId) return;
    const layer = id ? page.layers.find((item) => item.id === id) : undefined;
    try {
      slot.querySelector(".layer-thumbnail-image")?.remove();
      slot.classList.remove("has-preview");
      const preview = document.createElement("canvas");
      preview.width = THUMB_SIZE * 2;
      preview.height = THUMB_SIZE * 2;
      const ctx = preview.getContext("2d");
      if (!ctx) return;
      if (slot.dataset.thumbnail === "background") {
        if (!page.image?.naturalWidth || !page.image.naturalHeight) return;
        drawContained(ctx, page.image, page.image.naturalWidth, page.image.naturalHeight);
      } else if (layer?.type === "image") {
        if (layer.imageMissing || !layer.imageCanvas?.width || !layer.imageCanvas.height) return;
        const flips = imageFlips(layer);
        if (flips.x || flips.y) {
          ctx.translate(flips.x ? preview.width : 0, flips.y ? preview.height : 0);
          ctx.scale(flips.x ? -1 : 1, flips.y ? -1 : 1);
        }
        drawContained(ctx, layer.imageCanvas, layer.imageCanvas.width, layer.imageCanvas.height);
        if (layer.imageAdjustments) {
          const image = ctx.getImageData(0, 0, preview.width, preview.height);
          image.data.set(adjustImagePixels(image.data, layer.imageAdjustments));
          ctx.putImageData(image, 0, 0);
        }
      } else if (layer?.type === "shape") {
        const path = nodesToSvgPath(layer.pathNodes || [], layer.pathClosed !== false, layer.bbox.x, layer.bbox.y);
        if (!path) return;
        const style = layer.shapeStyle;
        const stroke = style?.stroke ? (style.strokeWidth ?? 2) : 0;
        const pad = stroke / 2;
        const width = Math.max(1, layer.bbox.w + stroke);
        const height = Math.max(1, layer.bbox.h + stroke);
        const scale = Math.min(preview.width / width, preview.height / height);
        ctx.translate((preview.width - width * scale) / 2 + pad * scale, (preview.height - height * scale) / 2 + pad * scale);
        ctx.scale(scale, scale);
        const shape = new Path2D(path);
        if (style?.fill) { ctx.fillStyle = style.fill; ctx.fill(shape); }
        if (style?.stroke) {
          ctx.strokeStyle = style.stroke;
          ctx.lineWidth = stroke;
          ctx.lineCap = style.lineCap ?? "round";
          ctx.lineJoin = style.lineJoin ?? "round";
          ctx.setLineDash(getStrokeDashArray(style.strokeDash, stroke, ctx.lineCap));
          ctx.stroke(shape);
        }
      } else return;
      preview.className = "layer-thumbnail-image";
      slot.appendChild(preview);
      slot.classList.add("has-preview");
    } catch {
      // Keep the layer icon when a preview cannot be drawn.
    }
  });
}

function drawContained(ctx: CanvasRenderingContext2D, source: CanvasImageSource, width: number, height: number): void {
  const scale = Math.min(ctx.canvas.width / width, ctx.canvas.height / height);
  const w = width * scale;
  const h = height * scale;
  ctx.drawImage(source, (ctx.canvas.width - w) / 2, (ctx.canvas.height - h) / 2, w, h);
}

/** Virtual rows act on whole groups, not single layers — no select/move/delete. */
function virtualRowHTML(
  kind: "dialogues" | "mask" | "background",
  name: string,
  sub: string,
  visible: boolean,
): string {
  return (
    '<div class="layer-row layer-row-virtual" data-virtual="' +
    kind +
    '">' +
    '<div class="layer-row-main">' +
    (kind === "background" ? '<span class="layer-thumbnail" data-thumbnail="background" aria-hidden="true">' : "") +
    '<i data-lucide="' +
    (kind === "dialogues"
      ? "message-square"
      : kind === "mask"
        ? "eraser"
        : "image") +
    '" class="layer-icon"></i>' +
    (kind === "background" ? "</span>" : "") +
    '<div class="layer-name-wrap">' +
    '<span class="layer-name">' +
    esc(name) +
    "</span>" +
    '<span class="layer-kind">' +
    esc(sub) +
    "</span>" +
    "</div>" +
    '<button class="layer-eye" data-action="toggle-visible" title="' +
    esc(i18n.t("layers.toggleVisible")) +
    '">' +
    (visible ? '<i data-lucide="eye"></i>' : '<i data-lucide="eye-off"></i>') +
    "</button>" +
    "</div>" +
    "</div>"
  );
}

function layerRowHTML(page: Page, layer: PageLayer, idx: number): string {
  const selected =
    page._selectedLayerIds && page._selectedLayerIds.length > 0
      ? page._selectedLayerIds.includes(layer.id)
      : page._selectedLayerId === layer.id;
  const expanded = page._expandedLayerId === layer.id;
  const kindLabel = i18n.t(KIND_KEYS[layer.type]);
  const name = esc(layerName(layer));
  const isText = layer.type === "text-dialogue" || layer.type === "text-free";
  const canRetranslate = isText && (layer.source || "").trim().length > 0;

  let html =
    '<div class="layer-row' +
    (selected ? " selected" : "") +
    (layer.locked ? " locked" : "") +
    '" data-layer-id="' +
    esc(layer.id) +
    '" draggable="true">' +
    '<div class="layer-row-main">' +
    '<span class="layer-index">' +
    (idx + 1) +
    "</span>" +
    (layer.type === "image" || layer.type === "shape" ? '<span class="layer-thumbnail" data-thumbnail="layer" aria-hidden="true">' : "") +
    '<i data-lucide="' +
    (layer.type === "image"
      ? "layers"
      : layer.type === "shape"
        ? "pen-tool"
        : "type") +
    '" class="layer-icon"></i>' +
    (layer.type === "image" || layer.type === "shape" ? "</span>" : "") +
    '<div class="layer-name-wrap">' +
    '<span class="layer-name">' +
    name +
    "</span>" +
    '<span class="layer-kind' +
    (layer.type === "image" && layer.imageMissing ? " layer-missing" : "") +
    '">' +
    esc(layer.type === "image" && layer.imageMissing
      ? i18n.t("layers.missingImage")
      : kindLabel) +
    "</span>" +
    "</div>" +
    '<div class="detection-actions">' +
    (canRetranslate
      ? '<button class="det-btn" data-action="retranslate" draggable="false" title="' +
        esc(i18n.t("layers.retranslate")) +
        '"><i data-lucide="languages"></i></button>'
      : "") +
    (layer.type === "image" && layer.imageMissing
      ? '<button class="det-btn" data-action="relink" draggable="false" title="' +
        esc(i18n.t("layers.relinkImage")) +
        '"><i data-lucide="link"></i></button>'
      : "") +
    '<button class="det-btn det-btn-danger" data-action="delete" draggable="false" title="' +
    esc(i18n.t("sidebar.delete")) +
    '"' +
    (layer.locked ? " disabled" : "") +
    '><i data-lucide="x"></i></button>' +
    "</div>" +
    (layer.type === "image" && layer.imageMissing
      ? ""
      : '<button class="layer-lock" data-action="toggle-lock" draggable="false" title="' +
        esc(i18n.t("layers.toggleLock")) +
        '">' +
        (layer.locked
          ? '<i data-lucide="lock"></i>'
          : '<i data-lucide="lock-open"></i>') +
        "</button>" +
        '<button class="layer-eye" data-action="toggle-visible" draggable="false" title="' +
        esc(i18n.t("layers.toggleVisible")) +
        '">' +
        (layer.visible
          ? '<i data-lucide="eye"></i>'
          : '<i data-lucide="eye-off"></i>') +
        "</button>") +
    "</div>";

  // Expanded editor for the selected text layer — one textarea at a time,
  // switched through the Original | Translation tabs (the other field keeps
  // its content; a dot on the inactive tab shows it's filled).
  // Only shown after double-click (expanded) to avoid accidental editor pop-ups.
  if (selected && expanded && isText) {
    const tab = editorTabFor(layer);
    const hasSrc = (layer.source || "").trim().length > 0;
    const hasTr = (layer.translation || "").trim().length > 0;
    html +=
      '<div class="layer-editor">' +
      '<div class="layer-editor-tabs">' +
      editorTabButton("source", tab, hasSrc && tab !== "source") +
      editorTabButton("translation", tab, hasTr && tab !== "translation") +
      "</div>" +
      '<textarea class="layer-editor-textarea' +
      (tab === "translation" ? " layer-editor-translation" : "") +
      '" data-field="' +
      tab +
      '" rows="4" draggable="false"' +
      (layer.locked ? " disabled" : "") +
      ' placeholder="' +
      esc(
        i18n.t(
          tab === "source"
            ? "layers.sourcePlaceholder"
            : "layers.translationPlaceholder",
        ),
      ) +
      '"></textarea>' +
      "</div>";
  }

  html += "</div>";
  return html;
}

export function wireEvents(): void {
  const items = document.querySelectorAll<HTMLElement>(
    ".layer-row[data-layer-id]",
  );
  // Editor tabs are per-selection state: drop the stored tab as soon as the
  // row collapses so a positional id reused elsewhere starts fresh.
  items.forEach(function (el) {
    if (!el.classList.contains("selected")) {
      const id = el.getAttribute("data-layer-id");
      if (id) {
        delete _editorTabs[id];
        // Collapse if this row lost selection.
      }
    }
  });
  items.forEach(function (el) {
    el.addEventListener("contextmenu", function (e) {
      e.preventDefault();
      e.stopPropagation();
      const target = e.target as HTMLElement;
      if (target.closest(".layer-editor")) return;

      const page = state.getActivePage();
      if (!page) return;
      const id = el.getAttribute("data-layer-id")!;
      const layer = page.layers.find((item) => item.id === id);
      if (!layer) return;
      const selectedIds = page._selectedLayerIds?.length
        ? [...page._selectedLayerIds]
        : page._selectedLayerId
          ? [page._selectedLayerId]
          : [];
      const isSelected = selectedIds.includes(id);
      if (!isSelected) {
        canvas.selectLayer(id, { origin: "sidebar" });
      } else {
        page._selectedFromSidebar = true;
      }
      const ids = isSelected ? selectedIds : [id];
      const selectedLayers = ids
        .map((selectedId) => page.layers.find((item) => item.id === selectedId))
        .filter((item): item is PageLayer => !!item);
      const single = selectedLayers.length === 1 ? selectedLayers[0] : null;
      const items: MenuItem[] = [
        { labelKey: "layers.rename", action: () => renameLayer(id, el) },
        { labelKey: "ctx.duplicate", separatorBefore: true, action: () => { canvas.selectLayer(id); canvas.copySelectedLayers(); canvas.pasteLayers(); } },
        { labelKey: layer.locked ? "ctx.unlock" : "ctx.lock", action: () => canvas.toggleLayerLocked(id) },
        { labelKey: layer.visible ? "ctx.hide" : "ctx.show", action: () => canvas.toggleLayerVisible(id) },
        { labelKey: "ctx.delete", danger: true, disabled: layer.locked, separatorBefore: true, action: () => canvas.deleteLayer(id) },
      ];
      if ((single?.type === "text-dialogue" || single?.type === "text-free") && (single.source || "").trim()) {
        items.splice(1, 0, {
          labelKey: "layers.retranslate",
          action: () => void translate.retranslateLayer(single.id),
        });
      }
      if (layer.type === "image" && layer.imageMissing) {
        items.push({
          labelKey: "layers.relinkImage",
          separatorBefore: true,
          action: () => void relinkImageLayer(id),
        });
      }
      contextMenu.show(e.clientX, e.clientY, items);
    });

    el.addEventListener("click", function (e) {
      const target = e.target as HTMLElement;
      if (target.closest(".layer-editor")) return;

      const id = el.getAttribute("data-layer-id") as string;
      const btn = target.closest(".det-btn") as HTMLButtonElement | null;
      const lock = target.closest(".layer-lock") as HTMLButtonElement | null;
      const eye = target.closest(".layer-eye") as HTMLButtonElement | null;

      if (lock) {
        e.stopPropagation();
        canvas.toggleLayerLocked(id);
        return;
      }

      if (eye) {
        e.stopPropagation();
        canvas.toggleLayerVisible(id);
        return;
      }

      if (btn && !btn.disabled) {
        e.stopPropagation();
        const action = btn.getAttribute("data-action");
        if (action === "delete") canvas.deleteLayer(id);
        else if (action === "relink") void relinkImageLayer(id);
        else if (action === "retranslate") void translate.retranslateLayer(id);
        return;
      }

      // Single click: select row; double click: expand editor (text layers only).
      // Clicking an already-expanded row collapses it.
      const page = state.getActivePage();
      const isToggle = !!(e.ctrlKey || e.metaKey);
      const isRange = !!e.shiftKey;
      if (
        !isToggle &&
        !isRange &&
        el.classList.contains("selected") &&
        page?._expandedLayerId === id
      ) {
        // Already selected + expanded → collapse editor
        canvas.expandLayer(null);
      } else {
        canvas.selectLayer(id, { toggle: isToggle, range: isRange, origin: "sidebar" });
      }
    });

    // Double-click: expand inline editor for text layers.
    el.addEventListener("dblclick", function (e) {
      if ((e.target as HTMLElement | null)?.closest(".layer-editor")) return;
      const id = el.getAttribute("data-layer-id") as string;
      const page = state.getActivePage();
      const layer = page?.layers.find(function (l) {
        return l.id === id;
      });
      if (
        !layer ||
        (layer.type !== "text-dialogue" && layer.type !== "text-free")
      )
        return;
      // Ensure sidebar origin before expanding, even when row already selected.
      canvas.selectLayer(id, { origin: "sidebar" });
      canvas.expandLayer(id);
    });
  });

  // Editor tab switching — the textarea loses focus on mousedown, so the
  // existing blur handler commits pending edits BEFORE this click fires.
  document
    .querySelectorAll<HTMLButtonElement>(".layer-editor-tab")
    .forEach(function (btn) {
      btn.addEventListener("click", function (e) {
        e.stopPropagation();
        const row = btn.closest(".layer-row") as HTMLElement | null;
        if (!row) return;
        const id = row.getAttribute("data-layer-id") as string;
        const tab = btn.getAttribute("data-tab") as "source" | "translation";
        const page = state.getActivePage();
        const layer = page?.layers.find(function (l) {
          return l.id === id;
        });
        if (!layer) return;
        _editorTabs[id] = tab;
        syncEditorTabs(row, tab, layer);
        const ta = row.querySelector<HTMLTextAreaElement>(
          ".layer-editor-textarea",
        );
        if (ta) {
          ta.setAttribute("data-field", tab);
          ta.classList.toggle(
            "layer-editor-translation",
            tab === "translation",
          );
          ta.placeholder = i18n.t(
            tab === "source"
              ? "layers.sourcePlaceholder"
              : "layers.translationPlaceholder",
          );
          ta.value =
            tab === "source" ? layer.source || "" : layer.translation || "";
        }
      });
    });

  // Drag & drop reorder (replaces the old ↑/↓ buttons).
  // Rows only accept drops from layers of the SAME type — the dialogue
  // block must stay ahead of free-text layers (parallel detection index).
  let dragId: string | null = null;
  let dragType: string | null = null;
  function dropIndicator(): NodeListOf<HTMLElement> {
    return document.querySelectorAll<HTMLElement>(
      ".layer-row.drop-before, .layer-row.drop-after",
    );
  }
  function clearDropIndicators(): void {
    dropIndicator().forEach(function (r) {
      r.classList.remove("drop-before", "drop-after");
    });
  }

  document
    .querySelectorAll<HTMLElement>(".layer-row[data-layer-id]")
    .forEach(function (el) {
      el.addEventListener("dragstart", function (e) {
        const t = e.target as HTMLElement;
        // Never start a drag from a button or the inline editor
        if (t.closest("button, textarea, input")) {
          e.preventDefault();
          return;
        }
        dragId = el.getAttribute("data-layer-id");
        const page = state.getActivePage();
        const layer = page?.layers.find(function (l) {
          return l.id === dragId;
        });
        dragType = layer ? layer.type : null;
        el.classList.add("dragging");
        if (e.dataTransfer) {
          e.dataTransfer.effectAllowed = "move";
          e.dataTransfer.setData("text/plain", dragId || "");
        }
      });

      el.addEventListener("dragend", function () {
        el.classList.remove("dragging");
        clearDropIndicators();
        dragId = null;
        dragType = null;
      });

      el.addEventListener("dragover", function (e) {
        const targetId = el.getAttribute("data-layer-id");
        if (!dragId || dragId === targetId) return;
        const page = state.getActivePage();
        if (!page) return;
        const layer = page.layers.find(function (l) {
          return l.id === dragId;
        });
        const target = page.layers.find(function (l) {
          return l.id === targetId;
        });
        if (
          !layer ||
          !target ||
          (layer.type !== "image" &&
            layer.type !== "shape" &&
            target.type !== "image" &&
            target.type !== "shape" &&
            dragType !== target.type)
        )
          return;
        e.preventDefault();
        if (e.dataTransfer) e.dataTransfer.dropEffect = "move";
        const rect = el.getBoundingClientRect();
        const before = e.clientY < rect.top + rect.height / 2;
        el.classList.toggle("drop-before", before);
        el.classList.toggle("drop-after", !before);
      });

      el.addEventListener("dragleave", function () {
        el.classList.remove("drop-before", "drop-after");
      });

      el.addEventListener("drop", function (e) {
        e.preventDefault();
        const targetId = el.getAttribute("data-layer-id");
        if (!dragId || dragId === targetId) return;
        const page = state.getActivePage();
        if (!page) return;
        const layer = page.layers.find(function (l) {
          return l.id === dragId;
        });
        const target = page.layers.find(function (l) {
          return l.id === targetId;
        });
        if (
          !layer ||
          !target ||
          (layer.type !== "image" &&
            layer.type !== "shape" &&
            target.type !== "image" &&
            target.type !== "shape" &&
            dragType !== target.type)
        )
          return;
        const rows = Array.from(
          document.querySelectorAll<HTMLElement>(".layer-row[data-layer-id]"),
        );
        const idx = rows.indexOf(el);
        const rect = el.getBoundingClientRect();
        const before = e.clientY < rect.top + rect.height / 2;
        canvas.moveLayerTo(dragId, before ? idx : idx + 1);
        clearDropIndicators();
      });
    });

  // Inline editors: set initial value + commit on blur
  document
    .querySelectorAll<HTMLTextAreaElement>(".layer-editor-textarea")
    .forEach(function (ta) {
      // Restore current value (kept out of innerHTML to avoid esc issues)
      const row = ta.closest(".layer-row") as HTMLElement | null;
      if (row) {
        const id = row.getAttribute("data-layer-id") as string;
        const field = ta.getAttribute("data-field") as "source" | "translation";
        const page = state.getActivePage();
        const layer = page?.layers.find(function (l) {
          return l.id === id;
        });
        if (layer)
          ta.value =
            field === "source" ? layer.source || "" : layer.translation || "";
      }
      ta.addEventListener("click", function (e) {
        e.stopPropagation();
      });
      ta.addEventListener("blur", function () {
        const r = ta.closest(".layer-row") as HTMLElement | null;
        if (!r) return;
        const id = r.getAttribute("data-layer-id") as string;
        const field = ta.getAttribute("data-field") as "source" | "translation";
        canvas.setLayerText(id, field, ta.value);
      });
      ta.addEventListener("keydown", function (e) {
        if (e.key === "Escape") ta.blur();
        // Enter commits the change and collapses the editor; Shift+Enter
        // inserts a newline.
        if (e.key === "Enter" && !e.shiftKey) {
          e.preventDefault();
          ta.blur(); // commits via the blur handler
          canvas.selectLayer(null); // collapse the editor
        }
        // The global shortcut handler ignores keydown while a textarea is
        // focused, so Ctrl+Z/Y must be handled here: commit the pending
        // edit first, then undo/redo, then refocus the rebuilt textarea so
        // the user stays in edit mode.
        const _undoRedo = function (fn: () => void): void {
          const row = ta.closest(".layer-row") as HTMLElement | null;
          const id = row?.getAttribute("data-layer-id") ?? null;
          const field = ta.getAttribute("data-field") as string | null;
          ta.blur(); // commits via the blur handler
          fn();
          if (id && field) {
            const row2 = document.querySelector<HTMLElement>(
              '.layer-row[data-layer-id="' + id + '"]',
            );
            const ta2 = row2?.querySelector<HTMLTextAreaElement>(
              '.layer-editor-textarea[data-field="' + field + '"]',
            );
            if (ta2) {
              ta2.focus();
              const len = ta2.value.length;
              ta2.setSelectionRange(len, len);
            }
          }
        };
        if ((e.ctrlKey || e.metaKey) && !e.altKey) {
          const k = e.key.toLowerCase();
          if (k === "z") {
            e.preventDefault();
            _undoRedo(e.shiftKey ? () => history.redo() : () => history.undo());
          } else if (k === "y") {
            e.preventDefault();
            _undoRedo(() => history.redo());
          }
        }
      });
    });

  // Virtual rows (mask group / background image) — eye toggles the whole
  // group, clicking the row body deselects the text layer.
  document
    .querySelectorAll<HTMLElement>(".layer-row[data-virtual]")
    .forEach(function (el) {
      el.addEventListener("click", function (e) {
        const target = e.target as HTMLElement;
        const eye = target.closest(".layer-eye") as HTMLButtonElement | null;
        if (eye) {
          e.stopPropagation();
          const kind = el.getAttribute("data-virtual");
          if (kind === "dialogues") canvas.toggleAllDialogues();
          else if (kind === "mask") canvas.toggleAllMasks();
          else canvas.toggleBackgroundVisible();
          return;
        }
        if (state.getActivePage()?._selectedLayerId) canvas.selectLayer(null);
      });
    });
}
