import { describe, expect, it } from "vitest";
import { McpSessionLifecycle } from "../renderer/lib/mcp/lifecycle";

describe("MCP session lifecycle", () => {
  it("locks during approval, activates only after approval, and unlocks on cancellation", () => {
    const lifecycle = new McpSessionLifecycle();
    let cancelled = 0;
    const epoch = lifecycle.requestApproval(() => { cancelled++; });
    expect(lifecycle.locked).toBe(true);
    expect(lifecycle.approve(epoch)).toBe(true);
    expect(lifecycle.active).toBe(true);
    lifecycle.stop();
    expect(lifecycle.locked).toBe(false);
    expect(cancelled).toBe(0);

    const pendingEpoch = lifecycle.requestApproval(() => { cancelled++; });
    expect(lifecycle.approve(pendingEpoch + 1)).toBe(false);
    lifecycle.stop();
    expect(cancelled).toBe(1);
  });

  it("rejects late mutation results after Stop", () => {
    const lifecycle = new McpSessionLifecycle();
    const epoch = lifecycle.requestApproval(() => undefined);
    expect(lifecycle.approve(epoch)).toBe(true);
    lifecycle.stop();
    expect(lifecycle.acceptsResult(epoch)).toBe(false);
  });

  it("ends only for session socket disconnect, not per-request socket close", () => {
    const lifecycle = new McpSessionLifecycle();
    const epoch = lifecycle.requestApproval(() => undefined);
    lifecycle.approve(epoch);
    expect(lifecycle.bridgeDisconnected(false)).toBe(false);
    expect(lifecycle.active).toBe(true);
    expect(lifecycle.bridgeDisconnected(true)).toBe(true);
    expect(lifecycle.locked).toBe(false);
  });
});
