# Architecture

Lumina is an Electron desktop application with a local Python inference service. Electron owns application and system integration; the renderer owns the interactive editing experience; Python serves model and translation operations.

## Components

- **Main process (`src/main/`)** — creates the application window, starts and stops the backend, and handles privileged work such as project files, exports, model/runtime management, fonts, and secrets.
- **Preload bridge (`src/preload.ts`)** — exposes a narrow, context-isolated API to the renderer. The renderer does not access Node.js or Electron APIs directly.
- **Shared contract (`src/shared/`)** — defines IPC channels, payload types, and the API available across the preload boundary.
- **Renderer (`src/renderer/`)** — implements the UI, canvas, project state, tools, and user-facing pipeline orchestration.
- **Python backend (`python/`)** — runs a local FastAPI service for detection, OCR, inpainting, generative fill, model management, and system-resource operations.

## Request flow

For an operation that uses the backend, the renderer's pipeline calls the preload API, which sends an IPC request to Electron's main process. The main process proxies the request to the local Python HTTP service and returns its response to the renderer. Long-running operations can stream progress through IPC. The main process launches the backend and waits for its `/health` endpoint before treating it as ready; it also stops the service during shutdown.

Project and export operations use dedicated preload/IPC handlers for filesystem access rather than allowing the renderer to access arbitrary local files. The preload bridge and shared contract are the boundary between the renderer and privileged desktop functionality. Experimental MCP support uses an authenticated local pipe/socket from a stdio bridge; main relays requests to renderer-owned project state. Read-only tools are available; edit-session safeguards remain under development. See [MCP integration](../guides/mcp/index.md).

## Local and external work

Detection, OCR, inpainting, and local generative-fill inference run through the Python backend using locally available models. Model downloads and runtime selection are managed by the app. Translation requests go from the backend to the provider configured by the user; Cloudflare generative fill also sends the selected image area to Cloudflare when that mode is chosen. Provider credentials are kept in the local secrets vault and injected by the main process for relevant requests.

See [Setup](setup.md) to run Lumina from source, [Testing](testing.md) for validation commands, and [Packaging](packaging.md) for distribution builds.
