import { state } from "../state";
import { models } from "../models";
import * as pageImages from "../project/page-images";
import { translateSettings } from "../pipeline/translate";
import { renderPageToCanvas } from "../export/render";
import { imageMetadataContent, pageTiles, regionLegend, type Rect } from "./view-geometry";
import type { Page } from "../../types";

const ids = new WeakMap<object, string>();
let nextPageId = 1;
function pageId(page: object): string {
  let id = ids.get(page);
  if (!id) { id = `page-${nextPageId++}`; ids.set(page, id); }
  return id;
}
function getPage(id: string | undefined): Page {
  const page = state.pages.find((p) => id === pageId(p));
  if (!page) throw new Error("Unknown page_id");
  return page;
}
function imageResult(canvas: HTMLCanvasElement, metadata: Record<string, unknown>) {
  return { content: [
    { type: "image" as const, data: canvas.toDataURL("image/png").split(",")[1], mimeType: "image/png" },
    imageMetadataContent(metadata),
  ] };
}
async function renderMode(page: Page, mode: string): Promise<HTMLCanvasElement> {
  if (mode === "original") {
    if (!await pageImages.ensurePageImage(page) || !page.image) throw new Error("Page image unavailable");
    const c = document.createElement("canvas"); c.width = page.naturalWidth; c.height = page.naturalHeight;
    c.getContext("2d")?.drawImage(page.image, 0, 0); return c;
  }
  const source = mode === "clean" ? { ...page, layers: page.layers.filter((layer) => layer.type !== "text-dialogue" && layer.type !== "text-free") } : page;
  const c = mode === "boxes" ? await renderMode(page, "original") : await renderPageToCanvas(source);
  if (mode === "boxes") {
    const ctx = c.getContext("2d");
    if (ctx) page.textDetections.forEach((detection, index) => {
      const b = detection.bbox; ctx.strokeStyle = "#ff3158"; ctx.lineWidth = Math.max(2, c.width / 800); ctx.strokeRect(b.x, b.y, b.w, b.h);
      ctx.fillStyle = "#ff3158"; ctx.font = `bold ${Math.max(16, c.width / 50)}px sans-serif`; ctx.fillText(String(index + 1), b.x, Math.max(16, b.y));
    });
  }
  return c;
}
function cropCanvas(source: HTMLCanvasElement, rect: Rect): HTMLCanvasElement {
  const c = document.createElement("canvas"); c.width = Math.max(1, Math.round(rect.w)); c.height = Math.max(1, Math.round(rect.h));
  c.getContext("2d")?.drawImage(source, rect.x, rect.y, rect.w, rect.h, 0, 0, c.width, c.height); return c;
}

export function initMcpRelay(): void {
  window.lumina.onMcpRequest((request) => {
    void (async () => {
      try {
        if (request.method === "get_capabilities") {
          const list = await models.check();
          const config = translateSettings.load();
          const readiness = await window.lumina.getMcpReadiness(config.provider);
          const mode = window.localStorage.getItem("generative-fill-mode") ?? "off";
          return { version: (await window.lumina.getAppInfo()).version, detect: list.some((model) => model.kind === "detect" && model.ready), ocr: list.some((model) => model.kind === "ocr" && model.ready), inpaint: Object.fromEntries(list.filter((model) => model.kind === "inpaint").map((model) => [model.id, model.ready])), generative_fill: { local: list.some((model) => model.kind === "generative_fill" && model.ready), cloud: readiness.cloudflare }, translator_configured: readiness.translation, session: { source: config.provider, target_language: config.targetLang, generative_fill: mode } };
        }
        if (request.method === "get_chapter_status") return { pages: state.pages.map((p, index) => ({ page_id: pageId(p), index, name: p.fileName, size: [p.naturalWidth, p.naturalHeight], region_count: p.textDetections.length, pipeline: { detection: !!p._pipelineDetectionDone, ocr: !!p._pipelineOcrDone, translation: !!p._pipelineTranslationDone, inpaint: !!p._pipelineInpaintDone }, agent: p.agent ?? null })) };
        if (request.method === "get_page") {
          const a = request.args as { page_id: string }; const page = getPage(a.page_id);
          return { page_id: a.page_id, name: page.fileName, size: [page.naturalWidth, page.naturalHeight], regions: page.textDetections.map((d, index) => { const layer = page.layers.find((l) => l.detectionId === d.id); return { id: d.id, number: regionLegend(page.textDetections.map((region) => region.id))[index].number, index, type: d.type ?? "unknown", bbox: d.bbox, source: layer?.source ?? d.text ?? "", translation: layer?.translation ?? d.translated ?? "", visible: d.visible ?? true, inpainted: !!d.inpainted, fit_status: layer?.fitStatus ?? null }; }), patches: page.inpaintMasks.map((m) => ({ id: m.id, bbox: m.bbox, owner_id: m.ownerId ?? null, kind: m.kind ?? "inpaint", visible: m.visible, opacity: m.opacity })), image_layers: page.layers.filter((l) => l.type === "image").map((l) => ({ id: l.id, bbox: l.bbox, owner_id: l.detectionId ?? null, visible: l.visible, opacity: l.opacity })) };
        }
        if (request.method === "view_page") {
          const a = request.args as { page_id: string; mode: string; tile?: number }; const page = getPage(a.page_id);
          const tiles = pageTiles(page.naturalWidth, page.naturalHeight); const tile = a.tile ?? 0;
          if (!Number.isInteger(tile) || tile < 0 || tile >= tiles.length) throw new Error("tile is out of range");
          const rendered = await renderMode(page, a.mode); const scale = Math.min(1, 1568 / Math.max(page.naturalWidth, tiles[tile].h));
          const selected = tiles[tile]; const result = cropCanvas(rendered, { x: selected.x, y: selected.y, w: selected.w, h: selected.h });
                    const out = document.createElement("canvas"); out.width = Math.max(1, Math.round(result.width * scale)); out.height = Math.max(1, Math.round(result.height * scale)); out.getContext("2d")?.drawImage(result, 0, 0, out.width, out.height);
                    const legend = a.mode === "boxes" ? regionLegend(page.textDetections.map((detection) => detection.id)) : undefined;
                    return imageResult(out, { tile: { index: tile, count: tiles.length, y: selected.y, height: selected.h }, crop_origin: { x: selected.x, y: selected.y }, scale, ...(legend ? { legend } : {}) });
        }
        if (request.method === "view_region") {
          const a = request.args as { page_id: string; rect: Rect; mode: string }; const page = getPage(a.page_id); const rendered = await renderMode(page, a.mode);
          const crop = a.rect; const clipped = { x: Math.max(0, crop.x), y: Math.max(0, crop.y), w: Math.min(rendered.width, crop.x + crop.w) - Math.max(0, crop.x), h: Math.min(rendered.height, crop.y + crop.h) - Math.max(0, crop.y) };
          if (clipped.w <= 0 || clipped.h <= 0) throw new Error("rect is outside page bounds");
          const scale = Math.min(1, 1568 / Math.max(clipped.w, clipped.h)); const output = cropCanvas(rendered, clipped);
          const scaled = document.createElement("canvas"); scaled.width = Math.max(1, Math.round(output.width * scale)); scaled.height = Math.max(1, Math.round(output.height * scale)); scaled.getContext("2d")?.drawImage(output, 0, 0, scaled.width, scaled.height);
          const legend = a.mode === "boxes" ? regionLegend(page.textDetections.map((detection) => detection.id)) : undefined;
          return imageResult(scaled, { crop_origin: { x: clipped.x, y: clipped.y }, scale, ...(legend ? { legend } : {}) });
        }
        if (request.method === "view_text_crops") {
          const a = request.args as { page_id: string; region_ids?: string[] }; const page = getPage(a.page_id);
          if (!await pageImages.ensurePageImage(page) || !page.image) throw new Error("Page image unavailable");
          const items = page.textDetections.filter((d) => !a.region_ids || a.region_ids.includes(d.id));
          const cellW = 320; const cellH = 240; const cols = 4;
          const output = document.createElement("canvas"); output.width = Math.min(cols, Math.max(1, items.length)) * cellW; output.height = Math.max(1, Math.ceil(items.length / cols)) * cellH;
                    const ctx = output.getContext("2d"); if (ctx) items.forEach((d, index) => { const x = (index % cols) * cellW, y = Math.floor(index / cols) * cellH; const b = d.bbox; const maxW = cellW - 16, maxH = cellH - 36; const scale = Math.min(maxW / b.w, maxH / b.h); const w = b.w * scale, h = b.h * scale; ctx.fillStyle = "white"; ctx.fillRect(x, y, cellW, cellH); ctx.drawImage(page.image!, b.x, b.y, b.w, b.h, x + (cellW - w) / 2, y + 28 + (maxH - h) / 2, w, h); ctx.fillStyle = "black"; ctx.font = "16px sans-serif"; ctx.fillText(`${index + 1}: ${d.id}`, x + 4, y + 18); });
                    return imageResult(output, { legend: regionLegend(items.map((d) => d.id)), crop_origin: { x: 0, y: 0 }, scale: 1 });
        }
        if (request.method === "get_translation_guide") { const config = translateSettings.load(); return { target_language: config.targetLang, llmInstruction: config.llmInstruction || await window.lumina.loadDefaultInstruction() }; }
        throw new Error("Unknown MCP method");
      } catch (error) { return { error: error instanceof Error ? error.message : String(error) }; }
    })().then((result) => window.lumina.respondMcp(request.id, result));
  });
}
