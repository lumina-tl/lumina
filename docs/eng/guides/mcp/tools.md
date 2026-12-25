# MCP tools

These read-only tools are available when Lumina runs with MCP enabled. Editing tools remain deferred until session, approval, and checkpoint support exist. Names, schemas, and descriptions come from `src/shared/mcp/tools.ts`.

| Tool | Planned purpose | Current behavior |
| --- | --- | --- |
| `get_capabilities` | No input. Returns app version, readiness booleans, translator configuration state | `detect` reflects readiness of selected/available model kind `detect`; credentials are boolean-only |
| `get_chapter_status` | No input. Returns ordered page IDs, dimensions, region counts, pipeline flags | Reports loaded pages only |
| `view_page` | `page_id`, `mode: "original"`. Returns scaled original image | Refuses unknown page IDs; output max edge 1568px |

`detect_page` and `translate_regions` are intentionally absent until session, user approval, and checkpoint tools are implemented.

See [implementation status](status.md).
