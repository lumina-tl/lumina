# Architecture

Lumina is an Electron desktop application with a Python inference backend.

- **Main process (`src/main/`)** manages the application window, backend lifecycle, file operations, model and font utilities, and export integration.
- **Preload (`src/preload.ts`)** exposes a context-isolated API to the renderer.
- **Shared contract (`src/shared/`)** holds IPC channels and types shared between processes.
- **Renderer (`src/renderer/`)** implements the interface, canvas, project state, pipeline orchestration, and user-facing tools.
- **Python backend (`python/`)** provides a FastAPI service for model inference and translation. The Electron main process starts and stops it.

The renderer communicates with the main process through the preload bridge rather than accessing Node.js APIs directly. Model operations and translation requests are served by the local backend HTTP API. Models execute locally where possible; configured translation providers receive translation requests.

For development setup, see [Setup](setup.md). The README's [architecture overview](../../../README.md#architecture) and source tree are the quick reference for repository locations.
