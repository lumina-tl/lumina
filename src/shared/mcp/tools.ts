import * as z from "zod/v4";

export const MCP_TOOL_NAMES = ["get_capabilities", "get_chapter_status", "get_page", "view_page", "view_region", "view_text_crops", "get_translation_guide"] as const;

const viewMode = z.enum(["original", "boxes", "clean", "result"]);
const rect = z.object({ x: z.number(), y: z.number(), w: z.number().positive(), h: z.number().positive() });

export const MCP_TOOL_DEFINITIONS = {
  get_capabilities: { description: "Read Lumina and model readiness. Works without an active chapter; returns an error when Lumina is closed or MCP is disabled.", inputSchema: z.object({}) },
  get_chapter_status: { description: "Read pages and processing status of the open chapter. Requires Lumina running with MCP enabled.", inputSchema: z.object({}) },
  get_page: { description: "Read page regions, translations, patches, and image-layer ownership without returning images.", inputSchema: z.object({ page_id: z.string().min(1) }) },
  view_page: { description: "Render original, boxes, clean, or result page view. Long pages use overlapping 1568px tiles.", inputSchema: z.object({ page_id: z.string().min(1), mode: viewMode, tile: z.number().int().nonnegative().optional() }) },
  view_region: { description: "Render a crop in original, boxes, clean, or result mode.", inputSchema: z.object({ page_id: z.string().min(1), rect, mode: viewMode }) },
  view_text_crops: { description: "Compose source-text crops into a numbered contact sheet.", inputSchema: z.object({ page_id: z.string().min(1), region_ids: z.array(z.string()).optional() }) },
  get_translation_guide: { description: "Read target language and translation instruction without loading secrets.", inputSchema: z.object({}) },
} as const;

export type McpToolName = (typeof MCP_TOOL_NAMES)[number];
