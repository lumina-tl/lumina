import { afterAll, describe, expect, it, vi } from "vitest";
import { Client } from "@modelcontextprotocol/client";
import { StdioClientTransport } from "@modelcontextprotocol/client/stdio";
import { build } from "esbuild";
import fs from "node:fs";
import path from "node:path";
import { IPC } from "../shared/bridge";

const state = vi.hoisted(() => ({ handlers: new Map<string, (...args: never[]) => unknown>(), dir: "" }));
vi.mock("electron", () => ({
  app: { getPath: () => state.dir, isPackaged: false },
  ipcMain: { handle: (name: string, handler: (...args: never[]) => unknown) => state.handlers.set(name, handler) },
}));
vi.mock("../main/system/secrets", () => ({ getSecret: () => undefined }));

import { registerMcpHandlers, stopMcpServer } from "../main/mcp/server";

const dir = fs.mkdtempSync(path.join(process.cwd(), ".mcp-test-"));
state.dir = dir;
afterAll(() => fs.rmSync(dir, { recursive: true, force: true }));

describe("MCP bridge and app server", () => {
  it("keeps the session alive across repeated job reads and forwards the SDK client name", async () => {
    const bridge = path.join(dir, "bridge.mjs");
    await build({ entryPoints: ["src/mcp/bridge.ts"], bundle: true, platform: "node", format: "esm", outfile: bridge, logLevel: "silent" });
    const disconnects: Array<{ leaseId: string; epoch?: number }> = [];
    let clientName: unknown;
    let epoch = 0;
    let approved = false;
    let failed = false;
    let pendingLease: string | undefined;
    let deferStart = false;
    registerMcpHandlers({ webContents: { send: (channel: string, payload?: { id: string; method: string; args: { client_name?: string }; leaseId?: string } | { leaseId: string; epoch?: number }) => {
      if (channel === IPC.mcpBridgeDisconnected) { disconnects.push(payload as { leaseId: string; epoch?: number }); return; }
      if (!payload || !("method" in payload)) return;
      if (payload.method === "start_chapter" && deferStart) { pendingLease = payload.leaseId; return; }
      let result: unknown;
      if (payload.method === "start_chapter") {
        clientName = payload.args.client_name;
        pendingLease = payload.leaseId;
        epoch++;
        approved = false;
        result = { job_id: `job-${epoch}`, status: "running" };
      } else if (payload.method === "get_job") result = failed ? { status: "failed" } : approved ? { status: "done", result: { session_epoch: epoch } } : { status: "running" };
      else result = { status: "ended" };
      state.handlers.get(IPC.mcpRespond)?.(undefined as never, { id: payload.id, result } as never);
    } } } as never);
    await state.handlers.get(IPC.mcpSetEnabled)?.(undefined as never, true as never);
    const connect = async (name: string) => {
      const transport = new StdioClientTransport({ command: process.execPath, args: [bridge], env: { ...process.env, LUMINA_MCP_CONNECTION: path.join(dir, "mcp", "connection.json") } as Record<string, string> });
      const client = new Client({ name, version: "1.0.0" });
      await client.connect(transport);
      return client;
    };
    const client = await connect("integration-client");
    const other = await connect("other-client");
    try {
      expect((await client.callTool({ name: "start_chapter", arguments: {} })).isError).not.toBe(true);
      expect(clientName).toBe("integration-client");
      const firstLease = pendingLease;
      expect(firstLease).toBeTruthy();
      expect((await client.callTool({ name: "get_job", arguments: { job_id: "job-1" } })).isError).not.toBe(true);
      approved = true;
      for (let i = 0; i < 2; i++) expect((await client.callTool({ name: "get_job", arguments: { job_id: "job-1" } })).isError).not.toBe(true);
      await other.callTool({ name: "get_job", arguments: { job_id: "job-1" } });
      expect((await other.callTool({ name: "end_chapter", arguments: {} })).isError).toBe(true);
      expect(disconnects).toEqual([]);
      expect((await client.callTool({ name: "end_chapter", arguments: {} })).isError).not.toBe(true);
      expect((await client.callTool({ name: "start_chapter", arguments: {} })).isError).not.toBe(true);
      const secondLease = pendingLease;
      expect(secondLease).not.toBe(firstLease);
      await client.callTool({ name: "get_job", arguments: { job_id: "job-1" } });
      await new Promise((resolve) => setTimeout(resolve, 100));
      expect(disconnects).toEqual([]);
      await client.close();
      await vi.waitFor(() => expect(disconnects).toEqual([{ leaseId: secondLease, epoch: undefined }]));
      await other.callTool({ name: "get_job", arguments: { job_id: "job-1" } });
      expect((await other.callTool({ name: "start_chapter", arguments: {} })).isError).not.toBe(true);
      failed = true;
      await other.callTool({ name: "get_job", arguments: { job_id: "job-3" } });
      failed = false;
      expect((await other.callTool({ name: "start_chapter", arguments: {} })).isError).not.toBe(true);
      approved = true;
      await other.callTool({ name: "get_job", arguments: { job_id: "job-4" } });
      const activeLease = pendingLease;
      await state.handlers.get(IPC.mcpReleaseLease)?.(undefined as never, activeLease as never);
      await new Promise((resolve) => setTimeout(resolve, 50));
      expect(disconnects).toEqual([{ leaseId: secondLease, epoch: undefined }]);
      expect((await other.callTool({ name: "start_chapter", arguments: {} })).isError).not.toBe(true);
      const finalLease = pendingLease;
      await other.callTool({ name: "end_chapter", arguments: {} });
      deferStart = true;
      const pendingStart = other.callTool({ name: "start_chapter", arguments: {} });
      await vi.waitFor(() => expect(pendingLease).not.toBe(finalLease));
      const pendingApprovalLease = pendingLease;
      await state.handlers.get(IPC.mcpReleaseLease)?.(undefined as never, pendingApprovalLease as never);
      const cancelledStart = await pendingStart;
      expect(cancelledStart.isError).toBe(true);
      deferStart = false;
      const resumedStart = await other.callTool({ name: "start_chapter", arguments: {} });
      expect(resumedStart.isError).not.toBe(true);
      const currentLease = pendingLease;
      await other.close();
      await vi.waitFor(() => expect(disconnects).toEqual([{ leaseId: secondLease, epoch: undefined }, { leaseId: currentLease, epoch: undefined }]));
    } finally {
      await client.close();
      await other.close();
      await stopMcpServer();
    }

  }, 15000);
});
