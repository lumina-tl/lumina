import * as z from "zod/v4";

export const MCP_TOOL_NAMES = ["get_capabilities", "get_chapter_status", "view_page"] as const;

export const MCP_TOOL_SCHEMAS = {
  get_capabilities: z.object({}),
  get_chapter_status: z.object({}),
  view_page: z.object({ page_id: z.string().min(1), mode: z.literal("original") }),
} as const;

export type McpToolName = (typeof MCP_TOOL_NAMES)[number];
