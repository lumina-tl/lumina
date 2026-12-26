import * as z from "zod/v4";

export const MCP_TOOL_NAMES = ["get_capabilities", "get_chapter_status", "get_page", "view_page", "view_region", "view_text_crops", "get_translation_guide", "start_chapter", "end_chapter", "get_job", "revert_page"] as const;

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
  start_chapter: { description: "Request Lumina approval and lock manual editing. Refuses if another session or pipeline operation is active; protects existing content unless overwrite is approved. Optional page_ids select runtime pages.", inputSchema: z.object({ page_ids: z.array(z.string().min(1)).optional() }) },
  end_chapter: { description: "End active session, discard late work, unlock editing, and return per-page statuses. Refuses when no session exists.", inputSchema: z.object({}) },


  get_job: { description: "Read or wait briefly for approval and chapter jobs; wait_seconds is capped at 45. Refuses unknown job IDs.", inputSchema: z.object({ job_id: z.string().min(1), wait_seconds: z.number().min(0).max(45).optional() }) },
  revert_page: { description: "Restore page content and agent status from the pre-mutation session checkpoint. Refuses pages without checkpoint.", inputSchema: z.object({ page_id: z.string().min(1) }) },
} as const;

export type McpToolName = (typeof MCP_TOOL_NAMES)[number];
