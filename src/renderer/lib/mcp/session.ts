import { state } from "../state";
import type { Page } from "../../types";
import { McpSessionLifecycle } from "./lifecycle";
import { pageId } from "./page-id";

export type WritableTarget =
  | { kind: "new-region" }
  | { kind: "region"; regionId: string }
  | { kind: "source" | "translation" | "style"; regionId: string }
  | { kind: "owner"; ownerId: string }
  | { kind: "cleanup" };

export interface SessionOptions { pageIds: string[]; allowOverwrite: boolean; clientName: string; protected: Set<Page>; pageById: (id: string) => Page | undefined }

export interface SessionSnapshot { textDetections: Page["textDetections"]; layers: Page["layers"]; inpaintMasks: Page["inpaintMasks"]; cleanupMask: Page["cleanupMask"]; pipeline: [boolean | undefined, boolean | undefined, boolean | undefined, boolean | undefined]; agent: Page["agent"] }
export interface SessionJob { id: string; status: "running" | "done" | "failed"; result?: unknown; error?: string; promise: Promise<void> }

const lifecycle = new McpSessionLifecycle();
let active: { options: SessionOptions; epoch: number; checkpoints: Map<Page, SessionSnapshot> } | null = null;
const sessionStartCheckpoint = new WeakMap<Page, SessionSnapshot>();
const jobs = new Map<string, SessionJob>();
const jobCancellations = new Map<string, () => void>();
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
  mcpSession.cancelJobs();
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
    this.cancelJobs();
    state.isRunning = false;
    return true;
  },
  get clientName(): string | null { return active?.options.clientName ?? null; },
  get pages(): Page[] { return active ? [...active.checkpoints.keys()] : []; },
  protectNewPages(pages: Page[]): void {
    if (!active || !lifecycle.active) return;
    const session = active;
    for (const page of pages) {
      if (session.options.pageIds.includes(pageId(page))) continue;
      const id = pageId(page);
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
  end(): void { lifecycle.stop(); active = null; this.cancelJobs(); },
  reset(): void { lifecycle.stop(); active = null; },
  approvalCancelled(): void { lifecycle.stop(); active = null; this.cancelJobs(); },
  isCurrent(expected: number): boolean { return !!active && active.epoch === expected && lifecycle.acceptsResult(expected); },
  protect(pages: Page[]): void {
    if (!active) throw new Error("session_required");
    if (!active.options.allowOverwrite) pages.forEach((page) => active?.options.protected.add(page));
  },
  assertWritable(page: Page, target: WritableTarget): void {
    if (!active) throw new Error("session_required: start_chapter approval required");
    if (!active.checkpoints.has(page) && !active.options.pageIds.includes(pageId(page))) throw new Error("page_not_in_session");
    if (!target) throw new Error("mutation_target_required");
    if (active.options.allowOverwrite) return;
    const original = sessionStartCheckpoint.get(page);
    if (!original) throw new Error("checkpoint_missing");
    const detection = "regionId" in target ? original.textDetections.find((item) => item.id === target.regionId) : undefined;
    const layers = "regionId" in target ? original.layers.filter((layer) => layer.id === target.regionId || layer.detectionId === target.regionId) : [];
    let protectedContent = false;
    switch (target.kind) {
      case "new-region": break;
      case "region": protectedContent = !!detection || layers.length > 0; break;
      case "style": protectedContent = layers.length > 0; break;
      case "source": protectedContent = !!detection?.text || layers.some((layer) => !!layer.source); break;
      case "translation": protectedContent = !!detection?.translated || layers.some((layer) => !!layer.translation); break;
      case "owner": protectedContent = original.inpaintMasks.some((mask) => mask.id === target.ownerId || mask.ownerId === target.ownerId) || original.layers.some((layer) => layer.id === target.ownerId || layer.detectionId === target.ownerId); break;
      case "cleanup": protectedContent = !!original.cleanupMask; break;
      default: throw new Error("invalid_mutation_target");
    }
    if (protectedContent) throw new Error("protected_content: content existed when chapter session began");
  },
  checkpoint(page: Page): void {
    if (!active) throw new Error("session_required");
    if (!active.checkpoints.has(page)) active.checkpoints.set(page, clonePageSnapshot(page));
  },
  async runMutation<T>(page: Page, target: WritableTarget, task: (epoch: number) => Promise<T>): Promise<T> {
    this.assertWritable(page, target);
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
    const restored = clonePageSnapshot({ ...page, textDetections: snapshot.textDetections, layers: snapshot.layers, inpaintMasks: snapshot.inpaintMasks, cleanupMask: snapshot.cleanupMask, agent: snapshot.agent });
    page.textDetections = restored.textDetections; page.layers = restored.layers;
    page.inpaintMasks = restored.inpaintMasks; page.cleanupMask = restored.cleanupMask;
    [page._pipelineDetectionDone, page._pipelineOcrDone, page._pipelineTranslationDone, page._pipelineInpaintDone] = snapshot.pipeline;
    page.agent = restored.agent;
  },
  createJob(promise: Promise<unknown>): SessionJob {
    const id = `job-${nextJob++}`;
    const job: SessionJob = { id, status: "running", promise: Promise.resolve() };
    const cancelled = new Promise<void>((resolve) => { jobCancellations.set(id, resolve); });
    const completion = promise.then((result) => { if (job.status === "running") { job.status = "done"; job.result = result; } }, (error: unknown) => { if (job.status === "running") { job.status = "failed"; job.error = error instanceof Error ? error.message : String(error); } });
    job.promise = Promise.race([completion, cancelled]).then(() => { jobCancellations.delete(id); });
    jobs.set(id, job);
    return job;
  },
  getJob(id: string): SessionJob | undefined { return jobs.get(id); },
  cancelJobs(): void {
    for (const job of jobs.values()) {
      if (job.status !== "running") continue;
      job.status = "failed"; job.error = "cancelled: session stopped";
      jobCancellations.get(job.id)?.();
    }
  },
  clearJobs(): void { jobs.clear(); },
};
