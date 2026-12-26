# MCP implementation status

Status reflects verified implementation only. Baseline checks ran before MCP changes.

## Phase status

| Phase | Status | Verification |
| --- | --- | --- |
| 0 — Skeleton | done | unit: npm test; protocol smoke: SDK client listed tools, received tool result and image, fake socket rejected wrong token, closed-app call returned isError; manual: user verified all three read tools in Codex on Windows with `npm run dev`; build, typecheck, lint passed |
| 1 — UI-free pipeline cores | done | `npm test` 150 passed; `npm run typecheck`, `npm run lint`, `npm run build`, `npm run test:mcp:smoke`, and `pytest python/tests` passed; focused regression tests cover regeneration, OCR, Windows client config, and fill-layer rendering |
| 2 — Read tools | done | unit: coordinate/tiling, mask coverage, and request ownership; protocol smoke, typecheck, lint, build, npm test, pytest |
| 3 — Session and jobs | done | `npm test`: 171 passed; `npm run typecheck`, `npm run lint`, `npm run build`, `npm run test:mcp:smoke`, `pytest python/tests` (60 passed), and `git diff --check` passed. Real bridge/server integration covers Stop after approval, Stop during pending approval without `get_job`, immediate restart, and no intentional-disconnect notification. Live GUI remains unverified. |
| 4 — Region, OCR, translation, style tools | not started | unverified |
| 5 — Inpaint and generative fill | not started | unverified |
| 6 — Workspace presence | not started | unverified |
| 7 — Docs and final review | partial | manual review |

## Tool status

| Tool | Status | Verification |
| --- | --- | --- |
| `get_capabilities` | done | protocol smoke; live Electron unverified |
| `get_chapter_status` | done | build/typecheck; live Electron unverified |
| `get_page` | done | build/typecheck; live Electron unverified |
| `view_page` | done | protocol image block smoke; live canvas unverified |
| `view_region` | done | build/typecheck; live canvas unverified |
| `view_text_crops` | done | build/typecheck; live canvas unverified |
| `get_translation_guide` | done | build/typecheck; live Electron unverified |

## Deviations

- Phase 1 review found latent gaps; fixed before final verification: fill regeneration now swaps image layers atomically, OCR checks region identity before mutating, and progress reaches UI.
- `translate_regions` and `detect_page` were removed from bridge and renderer relay; they remain deferred until session, approval, and checkpoint support.
- Tool names, schemas, and descriptions now live in `src/shared/mcp/tools.ts`; bridge registration and main socket validation consume shared contract.
- Fill rendering uses persistent `kind: "generative-fill"`, while recognizing legacy generated IDs and existing inpaint masks.
- `get_capabilities.detect` now checks model kind `detect`; local fill generation requires selected model readiness.
- Windows config test confirms paths are JSON-escaped once; bridge reports socket closure before response as an error.
- Checkout base `origin/main` contains commit `e3dd8c7`; repository version and current source verified before changes.
- Socket, token-authenticated transport, IPC relay, Settings tab, build and packaging resources, and bridge entry points exist. The smoke test exercises SDK stdio and a fake socket, not Electron IPC or GUI rendering.
- The authenticated `start_chapter` socket remains open as the bridge lease during approval and the session. Other tool calls use short-lived request sockets. Renderer Stop, approval cancellation, and internal reset explicitly release the matching lease through IPC; main clears ownership and closes that socket without emitting a disconnect. Unexpected loss of the currently owned lease signals a disconnect; stale lease closures do not. The renderer matches the lease ID before ending its session.
- Phase 2 read tools implemented; live Electron rendering, region crop behavior, and packaged launch remain unverified.

## Decisions made

- MCP server defaults off; stored enable preference starts it in the renderer after startup.
- Smoke transport uses a fake app socket, so live app response remains unverified.

## Known issues

- Live GUI verification remains outstanding for approval choices and unavailable-option labels, Stop visibility, editing lock with zoom/pan/page navigation, and disconnect recovery. Bridge/server integration uses a real bridge and socket server with mocked Electron IPC, not the live renderer.
- Live Electron output and client image forwarding remain unverified; Phase 2 unit/build/protocol gates pass.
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
