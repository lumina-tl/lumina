# MCP implementation status

Status reflects verified implementation only. Baseline checks ran before MCP changes.

## Phase status

| Phase | Status | Verification |
| --- | --- | --- |
| 0 — Skeleton | done | unit: npm test; protocol smoke: SDK client listed tools, received tool result and image, fake socket rejected wrong token, closed-app call returned isError; manual: user verified all three read tools in Codex on Windows with `npm run dev`; build, typecheck, lint passed |
| 1 — UI-free pipeline cores | done | `npm test` 132 passed; `npm run typecheck`, `npm run lint`, `npm run build` passed; `pytest python/tests` 60 passed; only new tests added; GUI detection behavior matches `origin/main`; detect refusal is MCP-only; GUI uses shared detect/OCR/translation/inpaint/fill cores |
| 2 — Read tools | not started | unverified |
| 3 — Session and jobs | not started | unverified |
| 4 — Region, OCR, translation, style tools | not started | unverified |
| 5 — Inpaint and generative fill | not started | unverified |
| 6 — Workspace presence | not started | unverified |
| 7 — Docs and final review | partial | manual review |

## Tool status

| Tool | Status | Verification |
| --- | --- | --- |
| `get_capabilities` | done | protocol smoke; live Electron unverified |
| `get_chapter_status` | done | build/typecheck; live Electron unverified |
| `view_page` | done | protocol image block smoke; live canvas unverified |
| Other tools | not started | unverified |

## Deviations

- Checkout base `origin/main` contains commit `e3dd8c7`; repository version and current source verified before changes.
- Socket, token-authenticated transport, IPC relay, Settings tab, build and packaging resources, and bridge entry points exist. The smoke test exercises SDK stdio and a fake socket, not Electron IPC or GUI rendering.
- Current methods expose only capabilities, basic chapter status, and original-image read. No editing, session approval, native-client manual test, or packaged launch was verified.

## Decisions made

- MCP server defaults off; stored enable preference starts it in the renderer after startup.
- Smoke transport uses a fake app socket, so live app response remains unverified.

## Known issues

- `get_capabilities` reports model readiness and selected provider without verifying provider credentials; status data is basic.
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
