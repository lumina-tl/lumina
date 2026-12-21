# Agent Instructions

## Project context

Lumina is an Electron desktop app with a TypeScript UI and a local Python inference service. Read the relevant documentation in [`docs/eng/development/`](docs/eng/development/index.md) before changing process or backend boundaries. User-facing behavior and workflows are documented in [`docs/eng/guides/`](docs/eng/index.md).

## Architecture boundaries

- `src/main/` owns Electron lifecycle, privileged OS and filesystem operations, project/export handling, secrets, and Python backend management.
- `src/preload.ts` exposes the limited renderer API. Keep the renderer isolated from Node.js and direct Electron access.
- `src/shared/` defines IPC channels, payload types, and shared contracts. Keep main, preload, and renderer changes consistent with these contracts.
- `src/renderer/` owns the UI, canvas, project state, and user-facing workflow.
- `python/` contains the local FastAPI backend and inference/provider integrations.
- Keep local model processing local. External requests must remain limited to the user-configured provider or explicitly selected cloud feature; never expose credentials to the renderer or logs.

See [Architecture](docs/eng/development/architecture.md) for request flow and process responsibilities.

## Change boundaries

- Make focused changes; preserve behavior outside the requested scope. Avoid unrelated refactors, formatting, and cleanup.
- Keep process responsibilities and IPC contracts intact. For cross-boundary changes, update each affected side and its focused tests.
- Keep renderer access behind the preload API; never expose credentials or secrets to renderer code or logs.
- Keep local inference local. Send data externally only to the user-configured provider or an explicitly selected cloud feature.
- Update relevant `docs/eng/` pages when user workflows, setup, architecture, testing, packaging, or localization changes. Update the English index when adding documentation pages.
- Do not commit secrets, generated build output, model files, or local environment data.

## Changelog and TODO

- For user-visible changes from the current task, add only relevant new entries to `CHANGELOG.md`; do not edit released sections or unrelated existing entries.
- Follow Keep a Changelog categories and format. Add entries under the existing `[Unreleased]`; create that section before the latest release only when absent. Never duplicate it.
- Keep each changelog bullet to at most 15 words, counting its bold label. Skip changelog entries for internal-only changes with no user-visible impact.
- Update `TODO.md` only for tasks completed or newly discovered within the current scope. Preserve unrelated items and file order; do not rewrite or bulk-clean the list.
- Keep TODO entries short and actionable in the file's existing checkbox format. Mark an item complete only when its work is verified; do not remove unrelated completed or pending items.

## Validation

- Add or update focused tests for changed behavior. Follow [Testing and validation](docs/eng/development/testing.md) and run the smallest relevant checks.
- Common commands: `npm test`, `npm run typecheck`, `npm run lint`, `npm run build`, and `pytest python/tests`.
- Report relevant checks that were not run and why.

## Further guidance

Use [Development setup](docs/eng/development/setup.md) for prerequisites and startup, [Testing and validation](docs/eng/development/testing.md) for checks, [Packaging](docs/eng/development/packaging.md) for release builds, and [Localization](docs/eng/development/localization.md) for language contributions. Follow [CONTRIBUTING.md](CONTRIBUTING.md) for Git workflow, commit conventions, attribution, and pull requests.
