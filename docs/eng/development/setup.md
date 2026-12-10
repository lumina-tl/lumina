# Development setup

## Prerequisites

- Node.js 22 or newer.
- Python 3.13 on Windows or Python 3.12 on Linux.
- Git and enough disk space for dependencies and model files.
- A compatible ONNX Runtime provider and GPU driver if you want GPU acceleration; CPU execution is also available.

## Install and run

Create a Python virtual environment and install backend dependencies:

```sh
python -m venv venv
venv\Scripts\pip install -r python\requirements.txt
```

On Linux, activate the environment with `source venv/bin/activate` and run `pip install -r python/requirements.txt` instead. Install frontend dependencies and run the application:

```sh
npm install
npm run dev
```

The Electron main process starts the Python backend automatically. For available test, type-check, and packaging commands, see [Testing](testing.md) and [Packaging](packaging.md). For model directory configuration and GPU execution providers, see [Models](../guides/models/index.md).
