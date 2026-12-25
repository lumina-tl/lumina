# MCP tools

These read-only tools are available when Lumina runs with MCP enabled. Chapter editing tools are not implemented.

| Tool | Planned purpose | Current behavior |
| --- | --- | --- |
| `get_capabilities` | No input. Returns app version, readiness booleans, translator configuration state | IPC may fail if renderer is closed |
| `get_chapter_status` | No input. Returns ordered page IDs, dimensions, region counts, pipeline flags | Reports loaded pages only |
| `view_page` | `page_id`, `mode: "original"`. Returns scaled original image | Refuses unknown page IDs; output max edge 1568px |

See [implementation status](status.md).
