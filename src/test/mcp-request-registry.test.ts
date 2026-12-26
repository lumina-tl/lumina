import { describe, expect, it } from "vitest";
import { RequestRegistry } from "../main/mcp/request-registry";

describe("MCP request ownership", () => {
  it("keeps slow requests alive when another socket closes", async () => {
    const registry = new RequestRegistry<string>();
    const fastSocket = {}, slowSocket = {};
    const slow = new Promise<string>((resolve) => registry.add("slow", slowSocket, resolve));
    const fast = new Promise<string>((resolve) => registry.add("fast", fastSocket, resolve));
    registry.resolve("fast", "fast result");
    expect(await fast).toBe("fast result");
    registry.cancelOwner(fastSocket, "cancelled");
    registry.resolve("slow", "slow result");
    expect(await slow).toBe("slow result");
  });
});
