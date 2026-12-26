import { state } from "../state";
import { models } from "../models";
import * as pageImages from "../project/page-images";
import { translateSettings } from "../pipeline/translate";
import { renderPageToCanvas } from "../export/render";
import { imageMetadataContent, pageTiles, regionLegend, type Rect } from "./view-geometry";
import type { Page } from "../../types";
import { dismissActiveDialog, showDialog } from "../ui/dialog";
import { mcpSession } from "./session";
import { assertAvailableForApproval, completeApproval } from "./approval";
import { pageId } from "./page-id";
import { history } from "../history";
import { sidebar } from "../sidebar";
import { canvas } from "../canvas/index";
import { markDirty } from "../project/dirty";
import { invalidateComposite } from "../canvas/render";

let pendingApprovalCancel: (() => void) | null = null;
let chapterChoice: ChapterChoice | null = null;
let chapterLeaseId: string | null = null;
const jobByKey = new Map<string, string>();
function createJob<T>(key: string, task: Promise<T>): { job_id: string; status: "running" } {
  const existing = jobByKey.get(key); if (existing) return { job_id: existing, status: "running" };
  const job = mcpSession.createJob(task);
  jobByKey.set(key, job.id);
  void job.promise.then(() => { if (jobByKey.get(key) === job.id) jobByKey.delete(key); });
  return { job_id: job.id, status: "running" };
}
function lockUi(): void {
  document.body.classList.add("mcp-session-active");
  if (document.getElementById("mcp-session-stop")) return;
  const stop = document.createElement("button"); stop.id = "mcp-session-stop"; stop.type = "button"; stop.textContent = "Stop MCP session"; stop.addEventListener("click", stopMcpSession); document.body.appendChild(stop);
}
export function isMcpSessionActive(): boolean { return mcpSession.active || pendingApprovalCancel !== null; }
function releaseChapterLease(leaseId: string | null): void {
  if (leaseId) void window.lumina.releaseMcpLease(leaseId);
}

export function stopMcpSession(): void {
  const leaseId = chapterLeaseId;
  const wasActive = mcpSession.active;
  pendingApprovalCancel?.(); pendingApprovalCancel = null;
  if (wasActive) mcpSession.end();
  else mcpSession.approvalCancelled();
  jobByKey.clear(); chapterChoice = null; chapterLeaseId = null;
  releaseChapterLease(leaseId);
  dismissActiveDialog(false);
  state.isRunning = false; document.getElementById("mcp-session-stop")?.remove(); document.body.classList.remove("mcp-session-active");
}
function pageStatus(page: Page): unknown { return { page_id: pageId(page), status: page.agent?.status ?? null, notes: page.agent?.notes ?? [] }; }

type ChapterChoice = { translation_source: string; sfx: string; generative_fill: string; allow_overwrite: boolean };
async function showChapterApproval(client: string, pageCount: number, isCancelled: () => boolean): Promise<ChapterChoice | null> {
  await models.check();
  const settings = translateSettings.load();
  const readiness = await window.lumina.getMcpReadiness(settings.provider);
  if (isCancelled()) return null;
  const selected: ChapterChoice = { translation_source: "script matching", sfx: "leave", generative_fill: "off", allow_overwrite: false };
  const response = await showDialog<boolean>({
    title: "Approve MCP chapter", message: `${client} requests access to ${pageCount} page(s).`,
    detail: "Existing content stays protected unless overwrite is enabled. Manual editing is locked until Stop or end_chapter.",
    type: "warning", cancelValue: false,
    buttons: [{ label: "Cancel", value: false }, { label: "Approve and lock editing", value: true, variant: "primary" }],
    onCreate: (overlay) => {
      const card = overlay.querySelector(".custom-dialog-content");
      if (!card) throw new Error("Approval dialog unavailable");
      const fields = document.createElement("div");
      const selectField = (label: string, key: "translation_source" | "sfx" | "generative_fill", choices: Array<{ value: string; label: string; reason?: string }>) => {
        const row = document.createElement("label"); row.style.display = "block"; row.style.marginTop = "10px"; row.textContent = `${label} `;
        const select = document.createElement("select"); select.setAttribute("aria-label", label);
        for (const item of choices) { const option = document.createElement("option"); option.value = item.value; option.textContent = item.reason ? `${item.label} — ${item.reason}` : item.label; option.disabled = !!item.reason; select.appendChild(option); }
        select.addEventListener("change", () => { selected[key] = select.value; }); row.appendChild(select); fields.appendChild(row);
      };
      selectField("Translation source", "translation_source", [{ value: "script matching", label: "Script matching" }, { value: "agent translates", label: "Agent translates" }, { value: "Lumina pipeline", label: "Lumina pipeline", reason: readiness.translation ? undefined : "Translator not configured" }]);
      selectField("SFX", "sfx", [{ value: "leave", label: "Leave" }, { value: "remove", label: "Remove" }, { value: "remove and translate", label: "Remove and translate" }]);
      selectField("Generative fill", "generative_fill", [{ value: "off", label: "Off" }, { value: "local", label: "Local", reason: models.ready("generative_fill") ? undefined : "Selected local model not ready" }, { value: "cloud", label: "Cloud", reason: readiness.cloudflare ? undefined : "Cloud credentials not configured" }]);
      const row = document.createElement("label"); row.style.display = "block"; row.style.marginTop = "10px"; const check = document.createElement("input"); check.type = "checkbox"; check.addEventListener("change", () => { selected.allow_overwrite = check.checked; }); row.append(check, document.createTextNode(" Allow overwriting existing content")); fields.appendChild(row);
      card.appendChild(fields);
    },
  });
  return response ? selected : null;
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
  window.lumina.onMcpBridgeDisconnected(({ leaseId }) => {
    if (chapterLeaseId !== leaseId) return;
    mcpSession.bridgeDisconnected(true); stopMcpSession();
  });
  window.lumina.onMcpRequest((request) => {
    void (async () => {
      try {
        if (request.method === "get_capabilities") {
          const list = await models.check();
          const config = translateSettings.load();
          const readiness = await window.lumina.getMcpReadiness(config.provider);
          const mode = window.localStorage.getItem("generative-fill-mode") ?? "off";
          return { version: (await window.lumina.getAppInfo()).version, detect: list.some((model) => model.kind === "detect" && model.ready), ocr: list.some((model) => model.kind === "ocr" && model.ready), inpaint: Object.fromEntries(list.filter((model) => model.kind === "inpaint").map((model) => [model.id, model.ready])), generative_fill: { local: list.some((model) => model.kind === "generative_fill" && model.ready), cloud: readiness.cloudflare }, translator_configured: readiness.translation, session: { source: config.provider, target_language: config.targetLang, generative_fill: mode, chapter: chapterChoice } };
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
          args.client_name ||= "Unknown client";
          const pendingKey = `start:${args.page_ids?.slice().sort().join(",") ?? "all"}`;
          const duplicateId = jobByKey.get(pendingKey);
          if (duplicateId && chapterLeaseId === request.leaseId) return { job_id: duplicateId, status: "running" };
          if (isMcpSessionActive()) throw new Error("busy: MCP session or approval already active");
          assertAvailableForApproval(state.isRunning);
          const pages = args.page_ids?.length ? args.page_ids.map((id) => getPage(id)) : [...state.pages];
          if (!pages.length) throw new Error("No chapter pages selected");
          if (!request.leaseId) throw new Error("session lease required");
          chapterLeaseId = request.leaseId;
          return createJob(pendingKey, new Promise((resolve, reject) => {
            let settled = false;
            const cancel = () => { if (!settled) { settled = true; dismissActiveDialog(false); reject(new Error("approval cancelled")); } };
            const approvalEpoch = mcpSession.requestApproval(cancel);
            pendingApprovalCancel = cancel;
            void showChapterApproval(args.client_name || "Unknown client", pages.length, () => settled).then((choice) => {
              if (settled) return; settled = true; pendingApprovalCancel = null;
              if (!choice) { releaseChapterLease(chapterLeaseId); chapterLeaseId = null; mcpSession.reset(); reject(new Error("approval cancelled")); return; }
              const protectedPages = new Set<Page>();
              const approvedOptions = { pageIds: pages.map(pageId), allowOverwrite: choice.allow_overwrite, clientName: args.client_name || "Unknown client", protected: protectedPages, pageById: (id: string) => state.pages.find((page) => pageId(page) === id) };
              const version = completeApproval({ isBusy: () => state.isRunning, approve: () => mcpSession.approve(approvalEpoch), begin: () => { const value = mcpSession.begin(approvedOptions); lockUi(); return value; }, reset: () => { releaseChapterLease(chapterLeaseId); chapterLeaseId = null; mcpSession.reset(); document.getElementById("mcp-session-stop")?.remove(); document.body.classList.remove("mcp-session-active"); } });
              chapterChoice = choice;
              resolve({ status: "started", page_ids: pages.map(pageId), ...choice, session_epoch: version, workflow: ["Process one page at a time in order: inspect regions and boxes, add missing dialogue, remove false positives; detect only untouched pages.", "OCR and compare crops; correct source text. Leave unreadable text empty, note it, and never guess.", "Script matching uses supplied translation verbatim; split lines if necessary, skip and note unmatched dialogue. Agent translation follows the guide; Lumina pipeline uses translate_regions.", "Clean only after matching; follow the SFX setting. Inspect crops, retry inpaint once, then use enabled generative fill or retain/restore the better result and note problems.", "Fix overflow, inspect result, inspect doubtful regions, then finish the page."] });
            }).catch((error: unknown) => { if (chapterLeaseId === request.leaseId) { releaseChapterLease(chapterLeaseId); pendingApprovalCancel = null; chapterLeaseId = null; mcpSession.reset(); } reject(error); });
          }));
        }
        if (request.method === "end_chapter") { if (!request.leaseId || request.leaseId !== chapterLeaseId) throw new Error("session lease mismatch"); if (!mcpSession.active) throw new Error("session_required"); const result = mcpSession.pages.map(pageStatus); stopMcpSession(); return { status: "ended", pages: result }; }
        if (request.method === "get_job") { const args = request.args as { job_id: string; wait_seconds?: number }; const job = mcpSession.getJob(args.job_id); if (!job) throw new Error("job_not_found"); if (job.status === "running" && (args.wait_seconds ?? 0) > 0) await Promise.race([job.promise, new Promise((resolve) => setTimeout(resolve, Math.min(45, args.wait_seconds ?? 0) * 1000))]); return { job_id: job.id, status: job.status, ...(job.result === undefined ? {} : { result: job.result }), ...(job.error ? { error: job.error } : {}) }; }
        if (request.method === "revert_page") { if (!request.leaseId || request.leaseId !== chapterLeaseId) throw new Error("session lease mismatch"); const args = request.args as { page_id: string }; const page = getPage(args.page_id); mcpSession.revert(page); history.snapshotPage(page); invalidateComposite(null); canvas.render(); sidebar.render(); markDirty(); return { page_id: args.page_id, reverted: true }; }
        throw new Error("Unknown MCP method");
      } catch (error) { return { error: error instanceof Error ? error.message : String(error) }; }
    })().then((result) => window.lumina.respondMcp(request.id, result));
  });
}
