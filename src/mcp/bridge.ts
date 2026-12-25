import { McpServer } from "@modelcontextprotocol/server";
import { serveStdio } from "@modelcontextprotocol/server/stdio";
import * as z from "zod/v4";
import fs from "node:fs";
import net from "node:net";
import crypto from "node:crypto";

function requestApp(method: string, args: unknown): Promise<unknown> {
  const configPath = process.env.LUMINA_MCP_CONNECTION;
  if (!configPath || !fs.existsSync(configPath)) return Promise.reject(new Error("Open Lumina and enable MCP in Settings → MCP."));
  const connection = JSON.parse(fs.readFileSync(configPath, "utf8")) as { address: string; token: string };
  return new Promise((resolve, reject) => {
    const socket = net.createConnection(connection.address);
    let buffer = "";
    let ready = false;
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
          if (!ready && message.ready) { ready = true; socket.write(JSON.stringify({ id, method, args }) + "\n"); }
          else if (message.id === id) { clearTimeout(timeout); socket.end(); resolve(message.result); }
        } catch (error) { clearTimeout(timeout); socket.destroy(); reject(error); }
      }
    });
    socket.on("error", (error) => { clearTimeout(timeout); reject(error); });
  });
}

export function createServer(): McpServer {
  const server = new McpServer({ name: "lumina", version: "0.8.0" });
  server.registerTool("translate_regions", {
    description: "Translate regions with source text on a page using Lumina's configured translation provider.",
    inputSchema: z.object({ page_id: z.string().min(1) }),
  }, async (args) => { try { return { content: [{ type: "text", text: JSON.stringify(await requestApp("translate_regions", args)) }] }; } catch (error) { return { content: [{ type: "text", text: error instanceof Error ? error.message : String(error) }], isError: true }; } });
  server.registerTool("get_capabilities", {
    description: "Read Lumina and model readiness. Works without an active chapter; returns an error when Lumina is closed or MCP is disabled.",
    inputSchema: z.object({}),
  }, async () => { try { return { content: [{ type: "text", text: JSON.stringify(await requestApp("get_capabilities", {})) }] }; } catch (error) { return { content: [{ type: "text", text: error instanceof Error ? error.message : String(error) }], isError: true }; } });
  server.registerTool("detect_page", {
    description: "Run detection on empty page; refuses pages with existing regions or text layers.",
    inputSchema: z.object({ page_id: z.string().min(1) }),
  }, async (args) => { try { return { content: [{ type: "text", text: JSON.stringify(await requestApp("detect_page", args)) }] }; } catch (error) { return { content: [{ type: "text", text: error instanceof Error ? error.message : String(error) }], isError: true }; } });
  server.registerTool("get_chapter_status", {
    description: "Read pages and processing status of the open chapter. Requires Lumina running with MCP enabled.",
    inputSchema: z.object({}),
  }, async () => { try { return { content: [{ type: "text", text: JSON.stringify(await requestApp("get_chapter_status", {})) }] }; } catch (error) { return { content: [{ type: "text", text: error instanceof Error ? error.message : String(error) }], isError: true }; } });
  server.registerTool("view_page", {
    description: "View original page image by runtime page ID. Requires Lumina running with MCP enabled.",
    inputSchema: z.object({ page_id: z.string().min(1), mode: z.literal("original") }),
  }, async (args) => { try { const result = await requestApp("view_page", args) as { content: Array<{ type: "image"; data: string; mimeType: string }> }; return { content: result.content }; } catch (error) { return { content: [{ type: "text", text: error instanceof Error ? error.message : String(error) }], isError: true }; } });
  return server;
}

serveStdio(createServer);
