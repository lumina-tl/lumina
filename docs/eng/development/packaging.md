# Packaging

Packaging commands run from the repository root and build the application before producing distributable artifacts. Install Node.js dependencies and the Python environment first; platform-specific outputs require their corresponding toolchains and runtimes.

## Windows

- `npm run dist:dml` — build the DirectML distribution for Windows.
- `npm run dist:cuda` — build the CUDA distribution for Windows.

## Linux

- `npm run dist:linux` — build the CPU AppImage.
- `npm run dist:linux:targz` — build the CPU tar.gz archive.
- `npm run dist:linux:cuda` — build the CUDA AppImage.

`npm run dist:all` builds the Windows DirectML and CUDA distributions. It does not build Linux artifacts. The scripts use Electron Builder and bundle the Python backend and model/runtime dependencies for their target. For GPU provider requirements and runtime selection, see [Models](../guides/models/execution-providers.md).

These commands create release artifacts under the build output directories; they do not publish releases. For development builds and validation commands, see [Testing](testing.md).
