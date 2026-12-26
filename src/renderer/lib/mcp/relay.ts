import { state } from "../state";
import { models } from "../models";
import * as pageImages from "../project/page-images";
import { translateSettings } from "../pipeline/translate";
import { renderPageToCanvas } from "../export/render";
import { imageMetadataContent, pageTiles, regionLegend, type Rect } from "./view-geometry";
import type { Page } from "../../types";
import { dismissActiveDialog, showDialog } from "../ui/dialog";
import { mcpSession } from "./session";
import { history } from "../history";
import { sidebar } from "../sidebar";
import { canvas } from "../canvas/index";
import { markDirty } from "../project/dirty";
import { invalidateComposite } from "../canvas/render";

let pendingApprovalCancel: (() => void) | null = null;
const jobByKey = new Map<string, string>();
function createJob<T>(key: string, task: Promise<T>): { job_id: string; status: "running" } {
  const existing = jobByKey.get(key); if (existing) return { job_id: existing, status: "running" };
  const job = mcpSession.createJob(task); jobByKey.set(key, job.id); void job.promise.then(() => jobByKey.delete(key)); return { job_id: job.id, status: "running" };
}
function lockUi(): void {
  document.body.classList.add("mcp-session-active");
  if (document.getElementById("mcp-session-stop")) return;
  const stop = document.createElement("button"); stop.id = "mcp-session-stop"; stop.type = "button"; stop.textContent = "Stop MCP session"; stop.addEventListener("click", stopMcpSession); document.body.appendChild(stop);
}
export function isMcpSessionActive(): boolean { return mcpSession.active || pendingApprovalCancel !== null; }
export function stopMcpSession(): void {
  const wasActive = mcpSession.active;
  pendingApprovalCancel?.(); pendingApprovalCancel = null;
  if (wasActive) mcpSession.end();
  else mcpSession.approvalCancelled();
  jobByKey.clear(); mcpSession.clearJobs();
  dismissActiveDialog(false);
  state.isRunning = false; document.getElementById("mcp-session-stop")?.remove(); document.body.classList.remove("mcp-session-active");
}
function pageStatus(page: Page): unknown { return { page_id: pageId(page), status: page.agent?.status ?? null, notes: page.agent?.notes ?? [] }; }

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
  window.lumina.onMcpBridgeDisconnected(() => { mcpSession.bridgeDisconnected(true); stopMcpSession(); });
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
        if (request.method === "start_chapter") {
          const args = request.args as { page_ids?: string[]; client_name?: string };
          args.client_name ||= await window.lumina.getMcpClientName();
          const pendingKey = `start:${args.page_ids?.slice().sort().join(",") ?? "all"}`;
          const duplicateId = jobByKey.get(pendingKey);
          if (duplicateId) return { job_id: duplicateId, status: "running" };
          if (isMcpSessionActive()) throw new Error("busy: MCP session or approval already active");
          const pages = args.page_ids?.length ? args.page_ids.map((id) => getPage(id)) : [...state.pages];
          if (!pages.length) throw new Error("No chapter pages selected");
          return createJob(pendingKey, new Promise((resolve, reject) => {
            let settled = false;
            const cancel = () => { if (!settled) { settled = true; dismissActiveDialog(false); reject(new Error("approval cancelled")); } };
            const approvalEpoch = mcpSession.requestApproval(cancel);
            pendingApprovalCancel = cancel;
            void showDialog<string | false>({ title: "Approve MCP chapter", message: `${args.client_name || "Agent"} requests access to ${pages.length} page(s). Existing page content will be protected.`, detail: "Lumina locks manual editing until session ends or Stop is pressed.", type: "warning", cancelValue: false, choices: [{ label: "Protect existing content", description: "Pages with existing content stay protected.", value: "protect", icon: "shield" }, { label: "Allow overwriting existing content", description: "Agent may edit content present when session starts.", value: "overwrite", icon: "alert-triangle" }], buttons: [{ label: "Cancel", value: false }, { label: "Approve and lock editing", value: "__submit__" as never, variant: "primary", submit: true }] }).then((choice) => {
              if (settled) return; settled = true; pendingApprovalCancel = null;
              if (choice === false || !choice) { mcpSession.approvalCancelled(); reject(new Error("approval cancelled")); return; }
              if (!mcpSession.approve(approvalEpoch)) { reject(new Error("approval cancelled")); return; }
              const allowOverwrite = choice === "overwrite";
              const protectedPages = new Set<Page>(allowOverwrite ? [] : pages.filter((page) => page.textDetections.length > 0 || page.layers.length > 0 || page.inpaintMasks.length > 0 || !!page.cleanupMask));
              const approvedOptions = { pageIds: pages.map(pageId), allowOverwrite, clientName: args.client_name || "Agent", protected: protectedPages, pageById: (id: string) => state.pages.find((page) => pageId(page) === id) };
              const version = mcpSession.begin(approvedOptions); lockUi(); resolve({ status: "started", page_ids: pages.map(pageId), allow_overwrite: allowOverwrite, session_epoch: version, translation_source: "script matching", sfx: "leave", generative_fill: "off", workflow: "Process pages in order; preserve source text exactly; never guess unreadable text; inspect result before finishing page." });
            }).catch(reject);
          }));
        }
        if (request.method === "end_chapter") { if (!mcpSession.active) throw new Error("session_required"); const result = mcpSession.pages.map(pageStatus); stopMcpSession(); return { status: "ended", pages: result }; }
        if (request.method === "get_job") { const args = request.args as { job_id: string; wait_seconds?: number }; const job = mcpSession.getJob(args.job_id); if (!job) throw new Error("job_not_found"); if (job.status === "running" && (args.wait_seconds ?? 0) > 0) await Promise.race([job.promise, new Promise((resolve) => setTimeout(resolve, Math.min(45, args.wait_seconds ?? 0) * 1000))]); return { job_id: job.id, status: job.status, ...(job.result === undefined ? {} : { result: job.result }), ...(job.error ? { error: job.error } : {}) }; }
        if (request.method === "revert_page") { const args = request.args as { page_id: string }; const page = getPage(args.page_id); mcpSession.revert(page); history.snapshotPage(page); invalidateComposite(null); canvas.render(); sidebar.render(); markDirty(); return { page_id: args.page_id, reverted: true }; }
        throw new Error("Unknown MCP method");
      } catch (error) { return { error: error instanceof Error ? error.message : String(error) }; }
    })().then((result) => window.lumina.respondMcp(request.id, result));
  });
}
