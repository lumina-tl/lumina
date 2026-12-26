import { state } from "../state";
import type { Page } from "../../types";
import { McpSessionLifecycle } from "./lifecycle";

export interface SessionOptions { pageIds: string[]; allowOverwrite: boolean; clientName: string; protected: Set<Page>; pageById: (id: string) => Page | undefined }

export interface SessionSnapshot { textDetections: Page["textDetections"]; layers: Page["layers"]; inpaintMasks: Page["inpaintMasks"]; cleanupMask: Page["cleanupMask"]; pipeline: [boolean | undefined, boolean | undefined, boolean | undefined, boolean | undefined]; agent: Page["agent"] }
export interface SessionJob { id: string; status: "running" | "done" | "failed"; result?: unknown; error?: string; promise: Promise<void> }

const lifecycle = new McpSessionLifecycle();
let active: { options: SessionOptions; epoch: number; checkpoints: Map<Page, SessionSnapshot> } | null = null;
const sessionStartCheckpoint = new WeakMap<Page, SessionSnapshot>();
const jobs = new Map<string, SessionJob>();
let nextJob = 1;

export function clonePageSnapshot(page: Page): SessionSnapshot {
  const layers = page.layers.map((layer) => {
    const copy = { ...layer, bbox: { ...layer.bbox }, typography: { ...layer.typography } };
    if (layer.imageCanvas instanceof HTMLCanvasElement) {
      const canvas = document.createElement("canvas"); canvas.width = layer.imageCanvas.width; canvas.height = layer.imageCanvas.height;
      canvas.getContext("2d")?.drawImage(layer.imageCanvas, 0, 0); copy.imageCanvas = canvas;
    }
    return copy;
  });
  const cleanupMask = page.cleanupMask ? { ...page.cleanupMask } : null;
  if (cleanupMask && page.cleanupMask?.cleanupCanvas) {
    const canvas = document.createElement("canvas"); canvas.width = page.cleanupMask.cleanupCanvas.width; canvas.height = page.cleanupMask.cleanupCanvas.height;
    canvas.getContext("2d")?.drawImage(page.cleanupMask.cleanupCanvas, 0, 0); cleanupMask.cleanupCanvas = canvas;
  }
  return { textDetections: page.textDetections.map((d) => ({ ...d, bbox: { ...d.bbox } })), layers, inpaintMasks: page.inpaintMasks.map((mask) => ({ ...mask, bbox: { ...mask.bbox }, selectionShapes: mask.selectionShapes?.map((shape) => shape.kind === "rect" ? { ...shape } : { ...shape, points: shape.points.map((point) => ({ ...point })) }) })), cleanupMask, pipeline: [page._pipelineDetectionDone, page._pipelineOcrDone, page._pipelineTranslationDone, page._pipelineInpaintDone], agent: page.agent ? { ...page.agent, notes: page.agent.notes.map((note) => ({ ...note })) } : undefined };
}

export function isMcpSessionActive(): boolean { return lifecycle.locked; }
export function notifyMcpBridgeDisconnected(sessionSocket: boolean): boolean {
  if (!lifecycle.bridgeDisconnected(sessionSocket)) return false;
  active = null;
  state.isRunning = false;
  return true;
}
export function isMcpPageProtected(page: Page): boolean { return !!active && !active.options.allowOverwrite && active.options.protected.has(page); }

export const mcpSession = {
  get active(): boolean { return active !== null && lifecycle.active; },
  requestApproval(cancel: () => void): number { return lifecycle.requestApproval(cancel); },
  approve(expectedEpoch: number): boolean { return lifecycle.approve(expectedEpoch); },
  bridgeDisconnected(sessionSocket: boolean): boolean {
    const disconnected = lifecycle.bridgeDisconnected(sessionSocket);
    if (!disconnected) return false;
    active = null;
    state.isRunning = false;
    return true;
  },
  get clientName(): string | null { return active?.options.clientName ?? null; },
  get pages(): Page[] { return active ? [...active.checkpoints.keys()] : []; },
  protectNewPages(pages: Page[]): void {
    if (!active || !lifecycle.active) return;
    const session = active;
    for (const page of pages) {
      if (session.options.pageIds.some((id) => session.options.pageById(id) === page)) continue;
      const id = `session-page-${nextPage++}`;
      pageIds.set(page, id);
      session.options.pageIds.push(id);
      const snapshot = clonePageSnapshot(page);
      sessionStartCheckpoint.set(page, snapshot);
      session.checkpoints.set(page, clonePageSnapshot(page));
      if (!session.options.allowOverwrite) session.options.protected.add(page);
    }
  },
  protectExistingPages(pages: Page[]): void {
    if (!active || active.options.allowOverwrite) return;
    for (const page of pages) {
      if (page.textDetections.length || page.layers.some((layer) => layer.type.startsWith("text-")) || page.inpaintMasks.length || page.cleanupMask || page.layers.length) active.options.protected.add(page);
    }
  },
  originalSnapshot(page: Page): SessionSnapshot | undefined { return sessionStartCheckpoint.get(page); },
  get allowOverwrite(): boolean { return active?.options.allowOverwrite ?? false; },
  begin(options: SessionOptions): number {
    if (active) throw new Error("busy: MCP chapter session already active");
    if (state.isRunning) throw new Error("busy: Lumina operation is active");
    const requested = options.pageIds.length ? options.pageIds.map(options.pageById) : state.pages;
    if (requested.some((page) => !page)) throw new Error("Unknown page_id");
    const selected = requested.filter((page): page is Page => !!page);
    if (!selected.length) throw new Error("No chapter pages selected");
    const checkpoints = new Map<Page, SessionSnapshot>();
    for (const page of selected) {
      const snapshot = clonePageSnapshot(page); sessionStartCheckpoint.set(page, snapshot); checkpoints.set(page, snapshot);
    }
    const protectedPages = options.allowOverwrite ? new Set<Page>() : new Set(selected.filter((page) => page.textDetections.length > 0 || page.layers.length > 0 || page.inpaintMasks.length > 0 || !!page.cleanupMask));
    if (!lifecycle.active) throw new Error("approval_required");
    const sessionEpoch = lifecycle.currentEpoch;
    active = { options: { ...options, pageIds: selected.map(pageId), protected: protectedPages }, epoch: sessionEpoch, checkpoints };
    return sessionEpoch;
  },
  end(): void { lifecycle.stop(); active = null; },
  approvalCancelled(): void { lifecycle.stop(); active = null; },
  isCurrent(expected: number): boolean { return !!active && active.epoch === expected && lifecycle.acceptsResult(expected); },
  protect(pages: Page[]): void {
    if (!active) throw new Error("session_required");
    if (!active.options.allowOverwrite) pages.forEach((page) => active?.options.protected.add(page));
  },
  assertWritable(page: Page): void {
    if (!active) throw new Error("session_required: start_chapter approval required");
    if (!active.options.pageIds.includes(pageId(page))) throw new Error("page_not_in_session");
    if (!active.options.allowOverwrite && active.options.protected.has(page)) throw new Error("protected_content: page existed when chapter session began");
  },
  checkpoint(page: Page): void {
    if (!active) throw new Error("session_required");
    if (!active.checkpoints.has(page)) active.checkpoints.set(page, clonePageSnapshot(page));
  },
  async runMutation<T>(page: Page, task: (epoch: number) => Promise<T>): Promise<T> {
    this.assertWritable(page);
    if (state.isRunning) throw new Error("busy: Lumina operation is active");
    const currentEpoch = active!.epoch;
    this.checkpoint(page);
    state.isRunning = true;
    try {
      const result = await task(currentEpoch);
      if (!this.isCurrent(currentEpoch)) throw new Error("cancelled: late result discarded");
      return result;
    } finally {
      if (this.isCurrent(currentEpoch)) state.isRunning = false;
    }
  },
  async waitFor<T>(task: Promise<T>, seconds = 0): Promise<{ result?: T; job_id?: string; status?: string }> {
    let settled = false;
    let result: T | undefined;
    const job = this.createJob(task.then((value) => { result = value; settled = true; return value; }).catch((error: unknown) => { settled = true; throw error; }));
    if (seconds > 0) await Promise.race([job.promise, new Promise((resolve) => setTimeout(resolve, Math.min(45, seconds) * 1000))]);
    if (settled) {
      if (job.status === "failed") throw new Error(job.error);
        return { result };
    }
    return { job_id: job.id, status: job.status };
  },
  isProtected(page: Page): boolean { return isMcpPageProtected(page); },
  revert(page: Page): void {
    if (!active) throw new Error("session_required");
    if (!active.options.pageIds.includes(pageId(page))) throw new Error("page_not_in_session");
    const snapshot = active.checkpoints.get(page);
    if (!snapshot) throw new Error("checkpoint_missing");
    page.textDetections = snapshot.textDetections.map((d) => ({ ...d })); page.layers = snapshot.layers.map((layer) => ({ ...layer }));
    page.inpaintMasks = snapshot.inpaintMasks.map((mask) => ({ ...mask })); page.cleanupMask = snapshot.cleanupMask ? { ...snapshot.cleanupMask } : null;
    [page._pipelineDetectionDone, page._pipelineOcrDone, page._pipelineTranslationDone, page._pipelineInpaintDone] = snapshot.pipeline;
    page.agent = snapshot.agent ? { ...snapshot.agent, notes: snapshot.agent.notes.map((note) => ({ ...note })) } : undefined;
    page.cleanupMask = snapshot.cleanupMask ? { ...snapshot.cleanupMask, cleanupCanvas: snapshot.cleanupMask.cleanupCanvas } : null;
    active.checkpoints.delete(page);
  },
  createJob(promise: Promise<unknown>): SessionJob {
    const id = `job-${nextJob++}`;
    const job: SessionJob = { id, status: "running", promise: Promise.resolve() };
    job.promise = promise.then((result) => { job.status = "done"; job.result = result; }, (error: unknown) => { job.status = "failed"; job.error = error instanceof Error ? error.message : String(error); });
    jobs.set(id, job);
    return job;
  },
  getJob(id: string): SessionJob | undefined { return jobs.get(id); },
  clearJobs(): void { jobs.clear(); },
};

const pageIds = new WeakMap<Page, string>(); let nextPage = 1;
function pageId(page: Page): string { let id = pageIds.get(page); if (!id) { id = `session-page-${nextPage++}`; pageIds.set(page, id); } return id; }
