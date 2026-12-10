# Testing and validation

Run commands from the repository root after installing the JavaScript dependencies.

| Command | Purpose |
| --- | --- |
| `npm test` | Run the Vitest test suite. |
| `npm run typecheck` | Check TypeScript types without producing a build. |
| `npm run build` | Build main, preload, and renderer bundles, then run the TypeScript check. |

The Python backend has a separate pytest suite. From the repository root, activate the project's Python environment, install `python/requirements.txt`, then run `pytest python/tests`. Run the smallest relevant test set during development; use the full suite before a broader release validation.

For source installation and environment prerequisites, see [Setup](setup.md). For distribution builds, see [Packaging](packaging.md).
