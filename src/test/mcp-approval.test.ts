import { describe, expect, it, vi } from "vitest";
import { assertAvailableForApproval, completeApproval } from "../renderer/lib/mcp/approval";

describe("chapter approval safety", () => {
  it("refuses an active operation before opening approval", () => {
    expect(() => assertAvailableForApproval(true)).toThrow(/busy/);
  });
  it("resets approval if the operation becomes busy or begin throws", () => {
    const reset = vi.fn();
    const approve = vi.fn(() => true);
    const begin = vi.fn(() => { throw new Error("begin failed"); });
    expect(() => completeApproval({ isBusy: () => true, approve, begin, reset })).toThrow(/busy/);
    expect(approve).not.toHaveBeenCalled();
    expect(() => completeApproval({ isBusy: () => false, approve, begin, reset })).toThrow("begin failed");
    expect(reset).toHaveBeenCalledTimes(2);
  });
});
