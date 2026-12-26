# MCP tools

These read-only tools are available when Lumina runs with MCP enabled. Editing tools remain deferred until session, approval, and checkpoint support exist. Names, schemas, and descriptions come from `src/shared/mcp/tools.ts`.

| Tool | Input | Current behavior |
| --- | --- | --- |
| `get_capabilities` | None | Returns version, model readiness, boolean-only credential state, and session settings |
| `get_chapter_status` | None | Returns ordered loaded pages, dimensions, region counts, pipeline flags, and agent status |
| `get_page` | `page_id` | Returns regions with stable `number` matching boxes view labels, translations, visibility/inpaint state, fit status, patches, and image-layer ownership; no image bytes |
| `view_page` | `page_id`, `mode`, optional `tile` | Supports `original`, `boxes`, `clean`, `result`; max edge 1568px; tall pages use overlapping tiles. Returns image plus JSON text content with scale, crop origin, tile metadata, and boxes legend when applicable |
| `view_region` | `page_id`, image-space `rect`, `mode` | Returns image plus JSON text content with scale, crop origin, and boxes legend when applicable; rejects out-of-page rects |
| `view_text_crops` | `page_id`, optional `region_ids` | Returns numbered source-image crops preserving aspect ratio, plus JSON text content with legend, crop origin, and scale |
| `get_translation_guide` | None | Returns target language and saved instruction or default prompt; never loads secrets |

All tools are read-only. Rendering uses offscreen canvases and does not change active page, selection, or zoom. `detect_page` and `translate_regions` remain absent until session, approval, and checkpoint support exists.

See [implementation status](status.md).
