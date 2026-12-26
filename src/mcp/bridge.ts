import { McpServer } from "@modelcontextprotocol/server";
import { serveStdio } from "@modelcontextprotocol/server/stdio";
import { MCP_TOOL_DEFINITIONS, MCP_TOOL_NAMES } from "../shared/mcp/tools";
import fs from "node:fs";
import net from "node:net";
import crypto from "node:crypto";

let sessionSocket: net.Socket | null = null;
function openSessionSocket(address: string, token: string): void {
  sessionSocket?.destroy();
  const socket = net.createConnection(address); sessionSocket = socket; let buffer = ""; let authenticated = false;
  socket.setEncoding("utf8");
  socket.on("connect", () => socket.write(JSON.stringify({ token }) + "\n"));
  socket.on("data", (chunk) => { buffer += chunk; for (let end; (end = buffer.indexOf("\n")) >= 0;) { const line = buffer.slice(0, end); buffer = buffer.slice(end + 1); try { const message = JSON.parse(line) as { ready?: boolean }; if (!authenticated && message.ready) { authenticated = true; socket.write(JSON.stringify({ session: true }) + "\n"); } } catch { socket.destroy(); } } });
  socket.on("close", () => { if (sessionSocket === socket) sessionSocket = null; });
}


export function requestApp(method: string, args: unknown): Promise<unknown> {
  const configPath = process.env.LUMINA_MCP_CONNECTION;
  if (!configPath || !fs.existsSync(configPath)) return Promise.reject(new Error("Open Lumina and enable MCP in Settings → MCP."));
  const connection = JSON.parse(fs.readFileSync(configPath, "utf8")) as { address: string; token: string };
  return new Promise((resolve, reject) => {
    const socket = net.createConnection(connection.address);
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
          if (!ready && message.ready) { ready = true; socket.write(JSON.stringify({ id, method, args: method === "start_chapter" ? { ...(args as object), client_name: "Agent" } : args }) + "\n"); }
          else if (message.id === id) {
            if (message.result && typeof message.result === "object" && "error" in message.result) throw new Error(String((message.result as { error: unknown }).error));
            settled = true; clearTimeout(timeout); if (method === "get_job" && message.result && typeof message.result === "object" && (message.result as { status?: string }).status === "done") { const jobResult = (message.result as { result?: unknown }).result; if (jobResult && typeof jobResult === "object" && "session_epoch" in jobResult) openSessionSocket(connection.address, connection.token); } if (method === "end_chapter") { sessionSocket?.end(); sessionSocket = null; } socket.end(); resolve(message.result);
          }
        } catch (error) { clearTimeout(timeout); socket.destroy(); reject(error); }
      }
    });
    socket.on("error", (error) => { if (settled) return; settled = true; clearTimeout(timeout); reject(error); });
    socket.on("close", () => {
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
        const result = await requestApp(name, args);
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
