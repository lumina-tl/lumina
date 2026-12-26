import { beforeEach, describe, expect, it } from "vitest";
import { RequestRegistry } from "../main/mcp/request-registry";
import { mcpSession } from "../renderer/lib/mcp/session";
import { pageId } from "../renderer/lib/mcp/page-id";
import { state } from "../renderer/lib/state";
import type { Page } from "../renderer/types";

function page(overrides: Partial<Page> = {}): Page {
  return { filePath: "page.png", fileName: "page.png", image: null, naturalWidth: 20, naturalHeight: 20, textDetections: [], layers: [], inpaintMasks: [], cleanupMask: null, backgroundVisible: true, _selectedTextIdx: null, _selectedLayerId: null, _expandedLayerId: null, _selectedMaskId: null, ...overrides };
}
const options = (pages: Page[], allowOverwrite = false) => ({ pageIds: pages.map((p) => p.fileName), allowOverwrite, clientName: "test", protected: new Set(allowOverwrite ? [] : pages), pageById: (id: string) => pages.find((p) => p.fileName === id) });

beforeEach(() => { mcpSession.end(); mcpSession.clearJobs(); state.isRunning = false; state.pages = []; state.activePageIdx = null; });

describe("MCP chapter safety", () => {
  it("protects pre-existing page content unless approval allows overwrite", () => {
    const existing = page({ textDetections: [{ id: "old", bbox: { x: 1, y: 1, w: 4, h: 4 }, confidence: 1, status: "auto" }] }); state.pages = [existing];
    let approval = mcpSession.requestApproval(() => undefined); mcpSession.approve(approval);
    mcpSession.begin(options([existing]));
    expect(() => mcpSession.assertWritable(existing, { kind: "new-region" })).not.toThrow();
    expect(() => mcpSession.assertWritable(existing, { kind: "region", regionId: "old" })).toThrow(/protected_content/);
    expect(() => mcpSession.assertWritable(existing, { kind: "region", regionId: "new" })).not.toThrow();
    expect(() => mcpSession.assertWritable(existing, { kind: "source", regionId: "old" })).not.toThrow();
    mcpSession.end();
    approval = mcpSession.requestApproval(() => undefined); mcpSession.approve(approval);
    mcpSession.begin(options([existing], true));
    expect(() => mcpSession.assertWritable(existing, { kind: "new-region" })).not.toThrow();
  });

  it("protects original fields and owners independently across revert", () => {
    const target = page({ textDetections: [{ id: "old", bbox: { x: 1, y: 1, w: 4, h: 4 }, confidence: 1, status: "auto", text: "source" }], inpaintMasks: [{ id: "patch", ownerId: "old", bbox: { x: 1, y: 1, w: 4, h: 4 }, imagePath: "patch.png", visible: true, opacity: 1 }] });
    state.pages = [target]; const approval = mcpSession.requestApproval(() => undefined); mcpSession.approve(approval); mcpSession.begin(options([target]));
    expect(() => mcpSession.assertWritable(target, { kind: "source", regionId: "old" })).toThrow(/protected_content/);
    expect(() => mcpSession.assertWritable(target, { kind: "translation", regionId: "old" })).not.toThrow();
    expect(() => mcpSession.assertWritable(target, { kind: "owner", ownerId: "old" })).toThrow(/protected_content/);
    expect(() => mcpSession.assertWritable(target, { kind: "owner", ownerId: "new" })).not.toThrow();
    target.textDetections[0].text = "changed"; mcpSession.revert(target);
    expect(target.textDetections[0].text).toBe("source");
    expect(() => mcpSession.assertWritable(target, { kind: "source", regionId: "old" })).toThrow(/protected_content/);
    expect(mcpSession.pages).toContain(target);
    mcpSession.checkpoint(target); target.textDetections[0].bbox.x = 9; mcpSession.revert(target);
    expect(target.textDetections[0].bbox.x).toBe(1);
    expect(mcpSession.pages).toContain(target);
  });

  it("requires and enforces mutation targets before running tasks", async () => {
    const target = page({ textDetections: [{ id: "old", bbox: { x: 1, y: 1, w: 4, h: 4 }, confidence: 1, status: "auto", text: "original" }] });
    state.pages = [target]; const approval = mcpSession.requestApproval(() => undefined); mcpSession.approve(approval); mcpSession.begin(options([target]));
    let ran = false;
    const task = async () => { ran = true; };
    await expect(mcpSession.runMutation(target, { kind: "source", regionId: "old" }, task)).rejects.toThrow(/protected_content/);
    expect(ran).toBe(false);
    await expect(mcpSession.runMutation(target, undefined as never, task)).rejects.toThrow(/mutation_target_required/);
    expect(ran).toBe(false);
    await mcpSession.runMutation(target, { kind: "new-region" }, task);
    expect(ran).toBe(true);
  });

  it("shares stable page IDs and distinguishes duplicate filenames", () => {
    const first = page(), second = page();
    expect(pageId(first)).toBe(pageId(first)); expect(pageId(first)).not.toBe(pageId(second));
    state.pages = [first, second]; const approval = mcpSession.requestApproval(() => undefined); mcpSession.approve(approval);
    mcpSession.begin({ ...options([], false), pageIds: [pageId(second)], pageById: (id) => state.pages.find((item) => pageId(item) === id) });
    expect(() => mcpSession.assertWritable(second, { kind: "new-region" })).not.toThrow();
    expect(() => mcpSession.assertWritable(first, { kind: "new-region" })).toThrow(/page_not_in_session/);
  });

  it("reverts page content and agent status to checkpoint", () => {
    const target = page(); state.pages = [target]; const approval = mcpSession.requestApproval(() => undefined); mcpSession.approve(approval); mcpSession.begin(options([target], true)); mcpSession.checkpoint(target);
    target.textDetections.push({ id: "new", bbox: { x: 2, y: 2, w: 3, h: 3 }, confidence: 1, status: "auto" }); target.agent = { status: "done", notes: [] };
    mcpSession.revert(target);
    expect(target.textDetections).toEqual([]); expect(target.agent).toBeUndefined();
  });

  it("discards late results after Stop", async () => {
    const target = page(); state.pages = [target]; const approval = mcpSession.requestApproval(() => undefined); mcpSession.approve(approval); mcpSession.begin(options([target], true));
    let finish!: (value: string) => void;
    const pending = new Promise<string>((resolve) => { finish = resolve; });
    const work = mcpSession.runMutation(target, { kind: "new-region" }, async (epoch) => { const result = await pending; if (!mcpSession.isCurrent(epoch)) throw new Error("cancelled: late result discarded"); target.agent = { status: "done", notes: [] }; return result; });
    mcpSession.end(); finish("late");
    await expect(work).rejects.toThrow(/late result discarded/); expect(target.agent).toBeUndefined();
  });

  it("keeps stopped jobs available and ignores late completion", async () => {
    const target = page(); state.pages = [target]; const approval = mcpSession.requestApproval(() => undefined); mcpSession.approve(approval); mcpSession.begin(options([target]));
    let finish!: (value: string) => void;
    const job = mcpSession.createJob(new Promise<string>((resolve) => { finish = resolve; }));
    const completed = mcpSession.createJob(Promise.resolve("done")); await completed.promise;
    mcpSession.end(); await job.promise;
    expect(mcpSession.getJob(job.id)).toMatchObject({ status: "failed", error: "cancelled: session stopped" });
    expect(mcpSession.getJob(completed.id)).toMatchObject({ status: "done", result: "done" });
    finish("late"); await Promise.resolve();
    expect(mcpSession.getJob(job.id)?.status).toBe("failed");
  });

  it("routes bridge disconnect through session lifecycle without an epoch counter", () => {
    const target = page(); state.pages = [target];
    const approval = mcpSession.requestApproval(() => undefined);
    expect(mcpSession.approve(approval)).toBe(true);
    mcpSession.begin(options([target], true));
    expect(mcpSession.bridgeDisconnected(false)).toBe(false);
    expect(mcpSession.active).toBe(true);
    state.isRunning = true;
    expect(mcpSession.bridgeDisconnected(true)).toBe(true);
    expect(state.isRunning).toBe(false);
    expect(mcpSession.active).toBe(false);
  });

  it("cancels only work owned by closed bridge socket", async () => {
    const registry = new RequestRegistry<string>(); const slowSocket = {}, fastSocket = {};
    const slow = new Promise<string>((resolve) => registry.add("slow", slowSocket, resolve));
    registry.add("fast", fastSocket, () => undefined);
    registry.cancelOwner(fastSocket, "bridge disconnected"); registry.resolve("slow", "ok");
    await expect(slow).resolves.toBe("ok");
  });
});
