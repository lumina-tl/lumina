# MCP tools

No MCP tool is currently usable against the Lumina app. The bridge lists these tools, but calls return `Open Lumina and enable MCP in Settings → MCP.` because socket transport and app relay are not implemented.

| Tool | Planned purpose | Current behavior |
| --- | --- | --- |
| `get_capabilities` | Read version, model readiness, and session settings | Returns unavailable error |
| `get_chapter_status` | Read chapter pages and processing status | Returns unavailable error |
| `view_page` | Return original page image by runtime page ID | Returns unavailable error |

See [implementation status](status.md).
