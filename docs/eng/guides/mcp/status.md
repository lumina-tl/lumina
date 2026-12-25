# MCP implementation status

Status reflects verified implementation only. Baseline checks ran before MCP changes.

## Phase status

| Phase | Status | Verification |
| --- | --- | --- |
| 0 — Skeleton | blocked | unit: baseline and final build; protocol smoke: not run; socket, IPC, Settings, and packaging absent |
| 1 — UI-free pipeline cores | not started | unverified |
| 2 — Read tools | not started | unverified |
| 3 — Session and jobs | not started | unverified |
| 4 — Region, OCR, translation, style tools | not started | unverified |
| 5 — Inpaint and generative fill | not started | unverified |
| 6 — Workspace presence | not started | unverified |
| 7 — Docs and final review | partial | manual review |

## Tool status

| Tool | Status | Verification |
| --- | --- | --- |
| `get_capabilities` | partial — lists in bridge; app connection unavailable | unverified |
| `get_chapter_status` | partial — lists in bridge; app connection unavailable | unverified |
| `view_page` | partial — original mode schema only; app connection unavailable | unverified |
| Other tools | not started | unverified |

## Deviations

- Checkout base `origin/main` contains commit `e3dd8c7`; repository version and current source verified before changes.
- No socket, IPC relay, Settings UI, packaging resource, or protocol smoke exists yet. Bridge tools return the documented closed/disabled error even when Lumina is open.
- Implementation currently covers only bridge registration and shared input schemas, not a usable app connection.

## Decisions made

- MCP remains unavailable until authenticated transport and app-side relay exist; no unsafe or unauthenticated fallback.
- Keep Phase 0 marked partial rather than claim unverified connectivity.

## Known issues

- MCP tools cannot execute against Lumina yet.
- `@modelcontextprotocol/server` and `@modelcontextprotocol/client` install reported 10 npm audit findings (8 moderate, 1 high, 1 critical); dependencies were not auto-updated.

## Manual test checklist

- [ ] Connect Codex and ask it to describe a feature visible only in `view_page` image.
- [ ] Connect Antigravity and ask it to describe a feature visible only in `view_page` image.
- [ ] Connect Claude Desktop and ask it to describe a feature visible only in `view_page` image.
- [ ] Connect Claude Code and ask it to describe a feature visible only in `view_page` image.
- [ ] Launch packaged Windows build and verify bridge starts.
- [ ] Launch Linux AppImage and verify bridge starts.
- [ ] Run full chapter in script-matching mode.
- [ ] Test local and cloud generative fill.
- [ ] Stop MCP operation mid-run and confirm UI unlocks.
