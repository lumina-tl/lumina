import * as z from "zod/v4";

export const MCP_TOOL_NAMES = ["get_capabilities", "get_chapter_status", "view_page"] as const;

export const MCP_TOOL_DEFINITIONS = {
  get_capabilities: { description: "Read Lumina and model readiness. Works without an active chapter; returns an error when Lumina is closed or MCP is disabled.", inputSchema: z.object({}) },
  get_chapter_status: { description: "Read pages and processing status of the open chapter. Requires Lumina running with MCP enabled.", inputSchema: z.object({}) },
  view_page: { description: "View original page image by runtime page ID. Requires Lumina running with MCP enabled.", inputSchema: z.object({ page_id: z.string().min(1), mode: z.literal("original") }) },
} as const;

export type McpToolName = (typeof MCP_TOOL_NAMES)[number];
