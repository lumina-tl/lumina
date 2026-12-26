import { state } from "../state";
import { mcpSession } from "../mcp/session";
import * as i18n from "../i18n";
import { ui } from "../ui";
import { history } from "../history";
import { canvas } from "../canvas/index";
import { getPageRasterSource, invalidateComposite } from "../canvas/render";
import { sidebar } from "../sidebar";
import { models } from "../models";
import * as storage from "../storage";
import { translateSettings } from "./translate";
import { log } from "../logger";
import { showContextBar, hideContextBar } from "../canvas/tools/select/context-bar";
import { clearSelections, isHoleShape, selections, selectionAABB, activeSelection, imgToStage, type SelectionShape } from "../canvas/tools/select/shared";
import { refreshOverlay } from "../canvas/tools/select/render";
import { createIcons } from "../ui/icons";
import { defaultTypography } from "../../types";
import type { InpaintMask, Page, PageLayer } from "../../types";

let maskIdSequence = 0;
let running = false;

/* ── Prompt panel (floating, draggable, SCM-style) ──
 * Two stacked rows: an optional idea row (hidden by default, opened via the
 * sparkle button) above the main English prompt textarea. Result of the generator
 * fills the prompt row. Anchored near the selection; drag by its header. */
let _panel: HTMLDivElement | null = null;
let _contextBarWasVisible = false;

function _closePanel(resolve: (value: string | null) => void, value: string | null): void {
  if (!_panel) return resolve(value);
  const el = _panel;
  _panel = null;
  el.remove();
  if (value === null && _contextBarWasVisible && selections.length) showContextBar();
  _contextBarWasVisible = false;
  resolve(value);
}

function _generatePrompt(idea: string): Promise<string> {
  return (async () => {
    if (!idea.trim()) throw new Error(i18n.t("generativeFill.ideaRequired"));
    const config = await translateSettings.loadWithSecrets();
    log.debug("fe", `generative-fill prompt request: provider=${config.provider}`);
    try {
      const result = await window.lumina.apiPost<{
        prompt?: string;
        error?: boolean;
        message?: string;
        detail?: string;
      }>("/generative-fill/prompt", {
        idea: idea.trim(),
        config,
      });
      if (result?.error)
        throw new Error(result.detail || result.message || i18n.t("generativeFill.promptAssistFailed"));
      const prompt = result?.prompt?.trim();
      if (!prompt) throw new Error(result?.detail || i18n.t("generativeFill.promptAssistFailed"));
      log.debug("fe", `generative-fill prompt response: received=${Boolean(prompt)}`);
      return prompt;
    } catch (error) {
      log.error("fe", `generative-fill prompt request failed: ${error instanceof Error ? error.message : String(error)}`);
      throw error;
    }
  })();
}

function _openPromptPanel(): Promise<string | null> {
  if (_panel) return new Promise((resolve) => _closePanel(resolve, null));
  const container = document.getElementById("canvas-container");
  if (!container) return Promise.resolve(null);
  const contextBar = document.getElementById("selectool-bar");
  _contextBarWasVisible = !!contextBar && contextBar.style.display !== "none";
  if (_contextBarWasVisible) hideContextBar();

  return new Promise((resolve) => {
    const panel = document.createElement("div");
    panel.className = "gf-prompt-panel";
    panel.setAttribute("role", "dialog");
    panel.setAttribute("aria-label", i18n.t("generativeFill.title"));

    // Header: drag handle + title + close — pipeline-bar pill style.
    const header = document.createElement("div");
    header.className = "gf-panel-header";
    const grip = document.createElement("div");
    grip.className = "gf-panel-grip";
    grip.innerHTML = '<i data-lucide="grip-vertical"></i>';
    const title = document.createElement("span");
    title.className = "gf-panel-title";
    title.textContent = i18n.t("generativeFill.title");
    const closeBtn = document.createElement("button");
    closeBtn.type = "button";
    closeBtn.className = "gf-panel-close";
    closeBtn.title = i18n.t("dialog.cancel");
    closeBtn.setAttribute("aria-label", i18n.t("dialog.cancel"));
    closeBtn.innerHTML = '<i data-lucide="x"></i>';
    header.appendChild(grip);
    header.appendChild(title);
    const sparkBtn = document.createElement("button");
    sparkBtn.type = "button";
    sparkBtn.className = "gf-spark";
    sparkBtn.title = i18n.t("generativeFill.promptAssist");
    sparkBtn.setAttribute("aria-label", i18n.t("generativeFill.promptAssist"));
    sparkBtn.innerHTML = '<i data-lucide="sparkles"></i>';
    header.appendChild(sparkBtn);
    header.appendChild(closeBtn);

    // Row 1 — optional idea row, hidden until the sparkle button opens it.
    const ideaRow = document.createElement("div");
    ideaRow.className = "gf-idea-row";
    ideaRow.hidden = true;
    const ideaInput = document.createElement("input");
    ideaInput.type = "text";
    ideaInput.className = "gf-idea-input";
    ideaInput.placeholder = i18n.t("generativeFill.ideaPlaceholder");
    const ideaGo = document.createElement("button");
    ideaGo.type = "button";
    ideaGo.className = "gf-idea-go";
    ideaGo.textContent = i18n.t("generativeFill.ideaGo");
    const ideaError = document.createElement("div");
    ideaError.className = "gf-idea-error";
    ideaError.hidden = true;
    ideaRow.appendChild(ideaInput);
    ideaRow.appendChild(ideaGo);
    ideaRow.appendChild(ideaError);

    // Row 2 — the main prompt. Sparkle button (SCM-style) sits inside the
    // textarea's top-right corner and toggles row 1.
    const promptWrap = document.createElement("div");
    promptWrap.className = "gf-prompt-wrap";
    const promptField = document.createElement("textarea");
    promptField.className = "gf-prompt-input";
    promptField.placeholder = i18n.t("generativeFill.prompt");
    promptField.maxLength = 2000;
    promptField.rows = 1;
    const fitPrompt = () => {
      promptField.style.height = "auto";
      const maxHeight = 180;
      promptField.style.height = `${Math.min(Math.max(promptField.scrollHeight, 38), maxHeight)}px`;
      promptField.style.overflowY = promptField.scrollHeight > maxHeight ? "auto" : "hidden";
    };
    promptField.addEventListener("input", fitPrompt);
    promptWrap.appendChild(promptField);

    const actions = document.createElement("div");
    actions.className = "gf-panel-actions";
    const cancelBtn = document.createElement("button");
    cancelBtn.type = "button";
    cancelBtn.className = "gf-btn";
    cancelBtn.textContent = i18n.t("dialog.cancel");
    const submitBtn = document.createElement("button");
    submitBtn.type = "button";
    submitBtn.className = "gf-btn gf-btn-primary";
    submitBtn.textContent = i18n.t("generativeFill.generate");
    actions.appendChild(cancelBtn);
    actions.appendChild(submitBtn);

    panel.appendChild(header);
    panel.appendChild(ideaRow);
    panel.appendChild(promptWrap);
    panel.appendChild(actions);
    panel.addEventListener("wheel", (event) => event.stopPropagation());
    container.appendChild(panel);
    _panel = panel;

    const submit = () => {
      const value = promptField.value.trim();
      if (!value) {
        promptField.focus();
        return;
      }
      _closePanel(resolve, value);
    };
    cancelBtn.addEventListener("click", () => _closePanel(resolve, null));
    closeBtn.addEventListener("click", () => _closePanel(resolve, null));
    submitBtn.addEventListener("click", submit);
    promptField.addEventListener("keydown", (event) => {
      if (event.key === "Enter" && !event.shiftKey) {
        event.preventDefault();
        submit();
      }
    });
    ideaInput.addEventListener("keydown", (event) => {
      if (event.key === "Enter") {
        event.preventDefault();
        ideaGo.click();
      }
    });

    sparkBtn.addEventListener("click", () => {
      ideaRow.hidden = !ideaRow.hidden;
      if (!ideaRow.hidden) ideaInput.focus();
    });
    sparkBtn.addEventListener("pointerdown", (event) => event.stopPropagation());

    ideaGo.addEventListener("click", async () => {
      ideaGo.disabled = true;
      sparkBtn.disabled = true;
      sparkBtn.classList.add("is-busy");
      ideaError.hidden = true;
      ideaGo.classList.add("is-busy");
      try {
        const generated = await _generatePrompt(ideaInput.value);
        promptField.value = generated;
        promptField.dispatchEvent(new Event("input"));
        ideaRow.hidden = true;
        promptField.focus();
        promptField.setSelectionRange(promptField.value.length, promptField.value.length);
      } catch (error) {
        ideaError.textContent = error instanceof Error ? error.message : String(error);
        ideaError.hidden = false;
      } finally {
        ideaGo.disabled = false;
        sparkBtn.disabled = false;
        ideaGo.classList.remove("is-busy");
        sparkBtn.classList.remove("is-busy");
      }
    });

    // Drag by grip handle (pipeline-bar style).
    let drag: { dx: number; dy: number } | null = null;
    header.addEventListener("pointerdown", (event) => {
      if ((event.target as HTMLElement).closest("button")) return;
      const rect = panel.getBoundingClientRect();
      const parentRect = container.getBoundingClientRect();
      drag = { dx: event.clientX - rect.left, dy: event.clientY - rect.top };
      panel.style.left = rect.left - parentRect.left + "px";
      panel.style.top = rect.top - parentRect.top + "px";
      panel.style.transform = "none";
      header.setPointerCapture(event.pointerId);
    });
    header.addEventListener("pointermove", (event) => {
      if (!drag) return;
      const parentRect = container.getBoundingClientRect();
      const w = panel.offsetWidth;
      const h = panel.offsetHeight;
      const x = Math.max(4, Math.min(container.clientWidth - w - 4, event.clientX - parentRect.left - drag.dx));
      const y = Math.max(4, Math.min(container.clientHeight - h - 4, event.clientY - parentRect.top - drag.dy));
      panel.style.left = x + "px";
      panel.style.top = y + "px";
    });
    header.addEventListener("pointerup", () => {
      drag = null;
    });

    // Outside click cancels.
    const onOutside = (event: MouseEvent) => {
      if (!_panel || _panel !== panel) return document.removeEventListener("mousedown", onOutside, true);
      if (panel.contains(event.target as Node)) return;
      document.removeEventListener("mousedown", onOutside, true);
      _closePanel(resolve, null);
    };
    setTimeout(() => document.addEventListener("mousedown", onOutside, true), 0);

    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        event.stopPropagation();
        document.removeEventListener("keydown", onKey, true);
        _closePanel(resolve, null);
      }
    };
    document.addEventListener("keydown", onKey, true);

    // Anchor near the selection, clamped to the canvas.
    const sel = activeSelection();
    if (sel) {
      const bbox = selectionAABB(sel);
      const a = imgToStage(bbox.x, bbox.y);
      const b = imgToStage(bbox.x + bbox.w, bbox.y + bbox.h);
      const cx = (a.x + b.x) / 2;
      const top = Math.min(a.y, b.y);
      requestAnimationFrame(() => {
        const w = panel.offsetWidth;
        const h = panel.offsetHeight;
        const left = Math.max(8, Math.min(container.clientWidth - w - 8, cx - w / 2));
        let y = top - h - 10;
        if (y < 8) y = Math.min(container.clientHeight - h - 8, top + (b.y - a.y) + 10);
        panel.style.left = left + "px";
        panel.style.top = y + "px";
      });
    } else {
      panel.style.left = "50%";
      panel.style.top = "80px";
      panel.style.transform = "translateX(-50%)";
    }

    createIcons({ nameAttr: "data-lucide", attrs: {}, root: panel });
    promptField.focus();
  });
}

function fileUrl(path: string): string {
  let normalized = path.replace(/\\/g, "/");
  if (!normalized.startsWith("/")) normalized = "/" + normalized;
  return "file://" + encodeURI(normalized).replace(/#/g, "%23").replace(/\?/g, "%3F");
}

function loadImage(path: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error("Could not load generated patch"));
    image.src = fileUrl(path);
  });
}

function shapeBounds(shape: SelectionShape): { x: number; y: number; w: number; h: number } {
  if (shape.kind === "rect") return { x: shape.x, y: shape.y, w: shape.w, h: shape.h };
  const xs = shape.points.map((point) => point.x);
  const ys = shape.points.map((point) => point.y);
  const x = Math.min(...xs), y = Math.min(...ys);
  return { x, y, w: Math.max(...xs) - x, h: Math.max(...ys) - y };
}

function shapePath(ctx: CanvasRenderingContext2D, shape: SelectionShape, x: number, y: number): void {
  ctx.beginPath();
  if (shape.kind === "rect") {
    ctx.rect(shape.x - x, shape.y - y, shape.w, shape.h);
  } else {
    shape.points.forEach((point, index) => {
      if (index === 0) ctx.moveTo(point.x - x, point.y - y);
      else ctx.lineTo(point.x - x, point.y - y);
    });
    ctx.closePath();
  }
}

function applySelectionAlpha(
  image: HTMLImageElement,
  bbox: { x: number; y: number; w: number; h: number },
  shapes: SelectionShape[],
): Promise<{ image: HTMLImageElement; canvas: HTMLCanvasElement; path: string }> {
  const output = document.createElement("canvas");
  output.width = image.naturalWidth;
  output.height = image.naturalHeight;
  const ctx = output.getContext("2d");
  if (!ctx) throw new Error("Could not create generated mask");
  ctx.drawImage(image, 0, 0);
  ctx.globalCompositeOperation = "destination-in";
  const scaleX = output.width / bbox.w;
  const scaleY = output.height / bbox.h;
  const alpha = document.createElement("canvas");
  alpha.width = output.width;
  alpha.height = output.height;
  const alphaCtx = alpha.getContext("2d");
  if (!alphaCtx) throw new Error("Could not create selection alpha");
  alphaCtx.save();
  alphaCtx.scale(scaleX, scaleY);
  for (const shape of shapes) {
    alphaCtx.globalCompositeOperation = isHoleShape(shapes, shape) ? "destination-out" : "source-over";
    shapePath(alphaCtx, shape, bbox.x, bbox.y);
    alphaCtx.fill("nonzero");
  }
  alphaCtx.restore();
  ctx.drawImage(alpha, 0, 0);
  return new Promise((resolve, reject) => {
    output.toBlob(async (blob) => {
      if (!blob) return reject(new Error("Could not encode generated mask"));
      try {
        const saved = await window.lumina.writeTempPng({
          data: new Uint8Array(await blob.arrayBuffer()),
          subdir: "generative-fill",
          name: `patch-${Date.now()}-${maskIdSequence}`,
        });
        const masked = await loadImage(saved.path);
        resolve({ image: masked, canvas: output, path: saved.path });
      } catch (error) {
        reject(error);
      }
    }, "image/png");
  });
}

async function compositeImagePath(page: Page): Promise<string> {
  const raster = getPageRasterSource(page);
  if (!(raster instanceof HTMLCanvasElement)) return page.filePath;
  const blob = await new Promise<Blob | null>((resolve) => raster.toBlob(resolve, "image/png"));
  if (!blob) return page.filePath;
  const saved = await window.lumina.writeTempPng({
    data: new Uint8Array(await blob.arrayBuffer()),
    subdir: "generative-fill-source",
    name: page.fileName,
  });
  return saved.path;
}

interface GeneratedPatch {
  mask: InpaintMask;
  imageCanvas: HTMLCanvasElement;
}

async function createPatches(
  page: Page,
  entries: Array<{ bbox: { x: number; y: number; w: number; h: number }; shapes: SelectionShape[] }>,
  prompt: string,
  mode: "local" | "cloudflare",
): Promise<GeneratedPatch[]> {
  const imagePath = await compositeImagePath(page);
  const requestedBoxes = entries.map(({ bbox }) => ({
    x: Math.max(0, Math.floor(bbox.x)),
    y: Math.max(0, Math.floor(bbox.y)),
    w: Math.min(page.naturalWidth, Math.ceil(bbox.x + bbox.w)) - Math.max(0, Math.floor(bbox.x)),
    h: Math.min(page.naturalHeight, Math.ceil(bbox.y + bbox.h)) - Math.max(0, Math.floor(bbox.y)),
  }));
  if (requestedBoxes.some((box) => box.w < 6 || box.h < 6))
    throw new Error(i18n.t("generativeFill.failed"));
  const result = await window.lumina.apiPost<{ results?: Array<{ bbox: InpaintMask["bbox"]; imagePath: string }> }>(
    "/generative-fill",
    {
      imagePath,
      boxes: requestedBoxes,
      prompt,
      model: models.selectedModel("generative_fill") || "flux_2_klein_4b",
      cloud: mode === "cloudflare" ? { mode: "cloud", provider: "cloudflare" } : null,
    },
  );
  if (!result || !Array.isArray(result.results) || result.results.length !== entries.length)
    throw new Error(i18n.t("generativeFill.failed"));

  return Promise.all(result.results.map(async (patch, index) => {
    const entry = { bbox: requestedBoxes[index], shapes: entries[index].shapes };
    const source = await loadImage(patch.imagePath);
    const masked = await applySelectionAlpha(source, patch.bbox, entry.shapes);
    return {
      imageCanvas: masked.canvas,
      mask: {
        id: `generative-fill-${Date.now()}-${maskIdSequence++}`,
        kind: "generative-fill",
        prompt,
        selectionShapes: entry.shapes.map((shape) => shape.kind === "rect" ? { ...shape } : { ...shape, points: shape.points.map((point) => ({ ...point })) }),
        bbox: patch.bbox,
        imagePath: masked.path,
        image: masked.image,
        visible: true,
        opacity: 1,
      },
    };
  }));
}

export async function generateCore(page: Page, entries: Array<{ bbox: { x: number; y: number; w: number; h: number }; shapes: SelectionShape[] }>, prompt: string, mode: "local" | "cloudflare", replaceOwnerId?: string): Promise<PageLayer[]> {
  if (mode === "local" && !models.ready("generative_fill")) throw new Error("Local generative fill model not ready");
  if (mode === "cloudflare") {
    const readiness = await window.lumina.getMcpReadiness("gemini");
    if (!readiness.cloudflare) throw new Error("Cloudflare credentials not configured");
  }
  const patches = await createPatches(page, entries, prompt, mode);
  const layers: PageLayer[] = patches.map(({ mask, imageCanvas }) => ({ id: mask.id, type: "image", name: i18n.t("generativeFill.layerName"), kind: "generative-fill", selectionShapes: mask.selectionShapes, bbox: { ...mask.bbox }, visible: true, opacity: 1, locked: true, typography: defaultTypography(), imageCanvas, imagePath: mask.imagePath }));
  if (replaceOwnerId) page.layers = page.layers.filter((layer) => layer.id !== replaceOwnerId);
  page.layers.push(...layers);
  return layers;
}

export async function generate(page: Page, entries: Array<{ bbox: { x: number; y: number; w: number; h: number }; shapes: SelectionShape[] }>, prompt: string, clearSelection: boolean): Promise<boolean> {
  if (running || state.isRunning || !entries.length) return false;
  if (mcpSession.active) { ui.toast("Stop MCP session before editing", "warn"); return false; }
  running = true;
  state.isRunning = true;
  const toast = ui.toast(i18n.t("generativeFill.running"), "running", 0);
  try {
    const mode = storage.getItem("generative-fill-mode") === "cloudflare" ? "cloudflare" : "local";
    const layers = await generateCore(page, entries, prompt, mode);
    page._selectedMaskId = null;
    page._selectedFromDetection = false;
    page._selectedFromSidebar = false;
    page._selectedLayerId = layers[layers.length - 1]?.id ?? null;
    page._selectedLayerIds = page._selectedLayerId ? [page._selectedLayerId] : [];
    page._selectedTextIdx = null;
    page._selectedTextIndices = [];
    page._expandedLayerId = null;
    if (clearSelection) {
      clearSelections();
      refreshOverlay();
      hideContextBar();
    }
    canvas.render();
    sidebar.render();
    history.snapshotPage(page);
    ui.dismissToast(toast);
    ui.toast(i18n.t("generativeFill.done", { count: layers.length }), "success", 3000);
    return true;
  } catch (error) {
    log.error("fe", `Generative fill failed: ${error}`);
    ui.dismissToast(toast);
    ui.toast(error instanceof Error ? error.message : i18n.t("generativeFill.failed"), "error");
    return false;
  } finally {
    state.isRunning = false;
    running = false;
    if (selections.length && clearSelection) showContextBar();
  }
}

export const generativeFill = {
  async run(): Promise<void> {
    const page = state.getActivePage();
    if (!page || !selections.length || state.isRunning) return;
    if (mcpSession.active) return;
    const picked = await _openPromptPanel();
    if (typeof picked !== "string" || !picked.trim()) return;
    const prompt = picked.trim();
    const entries = selections.map((selection) => ({
      bbox: selectionAABB(selection),
      shapes: selection.shapes,
    }));
    await generate(page, entries, prompt, true);
  },

  async regenerate(maskId: string, prompt: string): Promise<void> {
    const page = state.getActivePage();
    const old = page?.inpaintMasks.find((mask) => mask.id === maskId);
    const oldLayer = page?.layers.find((layer) => layer.id === maskId && layer.kind === "generative-fill");
    const shapes = old?.kind === "generative-fill" ? old.selectionShapes : oldLayer?.selectionShapes;
    if (!page || !shapes?.length || (!old && !oldLayer)) return;
    const bbox = shapes.reduce((combined, shape) => {
      const bounds = shapeBounds(shape);
      const x = Math.min(combined.x, bounds.x);
      const y = Math.min(combined.y, bounds.y);
      return {
        x,
        y,
        w: Math.max(combined.x + combined.w, bounds.x + bounds.w) - x,
        h: Math.max(combined.y + combined.h, bounds.y + bounds.h) - y,
      };
    }, { x: Infinity, y: Infinity, w: 0, h: 0 });
    if (running || state.isRunning) return;
    if (mcpSession.active) return;
    running = true;
    state.isRunning = true;
    const toast = ui.toast(i18n.t("generativeFill.running"), "running", 0);
    try {
      const mode = storage.getItem("generative-fill-mode") === "cloudflare" ? "cloudflare" : "local";
      const patches = await createPatches(page, [{ bbox, shapes }], prompt, mode);
      const replacement = patches[0]?.mask;
      if (!replacement) throw new Error(i18n.t("generativeFill.failed"));
      const sourceMask = page.inpaintMasks.some((mask) => mask.id === maskId && mask.kind === "generative-fill");
      if (sourceMask) {
        page.inpaintMasks = page.inpaintMasks.map((mask) => mask.id === maskId ? { ...replacement } : mask);
        page.layers = page.layers.filter((layer) => layer.id !== maskId);
      } else {
        const layerIndex = page.layers.findIndex((layer) => layer.id === maskId);
        if (layerIndex < 0) throw new Error("Generative fill source not found");
        const oldLayer = page.layers[layerIndex];
        page.layers.splice(layerIndex, 1, {
          id: replacement.id, type: "image", kind: "generative-fill", selectionShapes: replacement.selectionShapes, name: oldLayer.name ?? i18n.t("generativeFill.layerName"),
          bbox: { ...replacement.bbox }, visible: true, opacity: 1, locked: true,
          typography: defaultTypography(), imageCanvas: patches[0].imageCanvas, imagePath: replacement.imagePath,
        });
      }
      page._selectedLayerId = replacement.id;
      invalidateComposite(page.fileName);
      canvas.render();
      sidebar.render();
      history.snapshotPage(page);
      ui.dismissToast(toast);
      ui.toast(i18n.t("generativeFill.done", { count: 1 }), "success", 3000);
    } catch (error) {
      log.error("fe", `Generative fill retry failed: ${error}`);
      ui.dismissToast(toast);
      ui.toast(error instanceof Error ? error.message : i18n.t("generativeFill.failed"), "error");
    } finally {
      state.isRunning = false;
      running = false;
    }
  },
};

