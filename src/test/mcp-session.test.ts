import { beforeEach, describe, expect, it } from "vitest";
import { RequestRegistry } from "../main/mcp/request-registry";
import { mcpSession } from "../renderer/lib/mcp/session";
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
    expect(() => mcpSession.assertWritable(existing)).toThrow(/protected_content/);
    mcpSession.end();
    approval = mcpSession.requestApproval(() => undefined); mcpSession.approve(approval);
    mcpSession.begin(options([existing], true));
    expect(() => mcpSession.assertWritable(existing)).not.toThrow();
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
    const work = mcpSession.runMutation(target, async (epoch) => { const result = await pending; if (!mcpSession.isCurrent(epoch)) throw new Error("cancelled: late result discarded"); target.agent = { status: "done", notes: [] }; return result; });
    mcpSession.end(); finish("late");
    await expect(work).rejects.toThrow(/late result discarded/); expect(target.agent).toBeUndefined();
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
