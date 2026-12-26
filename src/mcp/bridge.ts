import { McpServer } from "@modelcontextprotocol/server";
import { serveStdio } from "@modelcontextprotocol/server/stdio";
import { MCP_TOOL_DEFINITIONS, MCP_TOOL_NAMES } from "../shared/mcp/tools";
import fs from "node:fs";
import net from "node:net";
import crypto from "node:crypto";

type Lease = { socket: net.Socket; id: string; jobId?: string };
let session: Lease | null = null;

export function requestApp(method: string, args: unknown, clientName = "Agent"): Promise<unknown> {
  const configPath = process.env.LUMINA_MCP_CONNECTION;
  if (!configPath || !fs.existsSync(configPath)) return Promise.reject(new Error("Open Lumina and enable MCP in Settings → MCP."));
  if (method === "start_chapter" && session?.socket.destroyed) session = null;
  if (method === "start_chapter" && session) return Promise.reject(new Error("MCP session already requested"));
  const connection = JSON.parse(fs.readFileSync(configPath, "utf8")) as { address: string; token: string };
  const leaseId = method === "start_chapter" ? crypto.randomUUID() : session?.id;
  return new Promise((resolve, reject) => {
    const socket = net.createConnection(connection.address);
    const lease: Lease | null = method === "start_chapter" ? { socket, id: leaseId! } : null;
    if (lease) session = lease;
    let buffer = "";
    let ready = false;
    let settled = false;
    const id = crypto.randomUUID();
    const timeout = setTimeout(() => { socket.destroy(); reject(new Error("MCP app request timed out")); }, 35000);
    socket.setEncoding("utf8");
    socket.on("connect", () => socket.write(JSON.stringify({ token: connection.token }) + "\n"));
    socket.on("data", (chunk) => {
      buffer += chunk;
      for (let end; (end = buffer.indexOf("\n")) >= 0;) {
        const line = buffer.slice(0, end); buffer = buffer.slice(end + 1);
        try {
          const message = JSON.parse(line) as { ready?: boolean; id?: string; result?: unknown };
          if (!ready && message.ready) {
            ready = true;
            socket.write(JSON.stringify({ id, method, leaseId, args: method === "start_chapter" ? { ...(args as object), client_name: clientName } : args }) + "\n");
          } else if (message.id === id) {
            if (message.result && typeof message.result === "object" && "error" in message.result) throw new Error(String((message.result as { error: unknown }).error));
            settled = true; clearTimeout(timeout);
            if (lease && message.result && typeof message.result === "object" && "job_id" in message.result && typeof message.result.job_id === "string") lease.jobId = message.result.job_id;
            if (method === "get_job" && session && session.id === leaseId && args && typeof args === "object" && "job_id" in args && args.job_id === session.jobId && message.result && typeof message.result === "object" && "status" in message.result && message.result.status === "failed") { session.socket.end(JSON.stringify({ release: true, leaseId }) + "\n"); session = null; }
            if (method === "end_chapter" && session && session.id === leaseId) { session.socket.end(JSON.stringify({ release: true, leaseId }) + "\n"); session = null; }
            if (lease && (!message.result || typeof message.result !== "object" || !("job_id" in message.result))) { socket.end(); if (session === lease) session = null; }
            if (!lease) socket.end();
            resolve(message.result);
          }
        } catch (error) { clearTimeout(timeout); socket.destroy(); reject(error); }
      }
    });
    socket.on("error", (error) => { if (settled) return; settled = true; clearTimeout(timeout); reject(error); });
    socket.on("close", () => {
      if (session === lease) session = null;
      if (!settled) { settled = true; clearTimeout(timeout); reject(new Error(ready ? "MCP app socket closed before response" : "MCP app socket closed before ready")); }
    });
  });
}

export function createServer(): McpServer {
  const server = new McpServer({ name: "lumina", version: "0.8.0" });
  for (const name of MCP_TOOL_NAMES) {
    const definition = MCP_TOOL_DEFINITIONS[name];
    server.registerTool(name, definition, async (args) => {
      try {
        const result = await requestApp(name, args, server.server.getClientVersion()?.name || "Agent");
        if (name === "view_page" || name === "view_region" || name === "view_text_crops") return result as { content: Array<{ type: "image"; data: string; mimeType: string } | { type: "text"; text: string }> };
        return { content: [{ type: "text", text: JSON.stringify(result) }] };
      } catch (error) {
        return { content: [{ type: "text", text: error instanceof Error ? error.message : String(error) }], isError: true };
      }
    });
  }
  return server;
}

serveStdio(createServer);
