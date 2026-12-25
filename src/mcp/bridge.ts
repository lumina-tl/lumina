import { McpServer } from "@modelcontextprotocol/server";
import { serveStdio } from "@modelcontextprotocol/server/stdio";
import * as z from "zod/v4";

const unavailable = {
  content: [{ type: "text" as const, text: "Open Lumina and enable MCP in Settings → MCP." }],
  isError: true,
};

export function createServer(): McpServer {
  const server = new McpServer({ name: "lumina", version: "0.8.0" });
  server.registerTool("get_capabilities", {
    description: "Read Lumina and model readiness. Works without an active chapter; returns an error when Lumina is closed or MCP is disabled.",
    inputSchema: z.object({}),
  }, async () => unavailable);
  server.registerTool("get_chapter_status", {
    description: "Read pages and processing status of the open chapter. Requires Lumina running with MCP enabled.",
    inputSchema: z.object({}),
  }, async () => unavailable);
  server.registerTool("view_page", {
    description: "View original page image by runtime page ID. Requires Lumina running with MCP enabled.",
    inputSchema: z.object({ page_id: z.string().min(1), mode: z.literal("original") }),
  }, async () => unavailable);
  return server;
}

serveStdio(createServer);
