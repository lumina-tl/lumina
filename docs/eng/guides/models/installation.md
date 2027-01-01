# Installing and managing models

Open **Settings → Models** and choose a task tab. Select a model row to see its description, size, license notes, and **Ready** or **Missing** status. To switch models, select the row you want; to install it, use its **Download** action if it is missing. These are separate steps: selecting a missing model does not download its files. The pipeline controls become available once a required model is installed.

For missing models, `~` marks an estimated total download size when known. This is the full package size, not the remaining bytes if some files already exist. Installed models show the measured local size instead; an unavailable estimate appears as `—`.

To remove an installed model, use its delete action and confirm. This frees disk space, but the model cannot be used again until it is downloaded. Optional models can remain uninstalled if you do not need their features.

## Model directory

The model directory can be changed in **Settings → Models**. Lumina resolves it in this order:

1. The `LUMINA_MODEL_DIR` environment variable, if set.
2. The location saved in Settings.
3. The platform default: `%APPDATA%\\Lumina\\models` on Windows or `~/.config/lumina/models` on Linux.

For a source checkout, set `LUMINA_MODEL_DIR` in `.env` to the repository's `models/` directory. If moving models, copy the expected files into the new directory, change the path in Settings, then verify each model shows **Ready**.

Model downloads can be large. Check available disk space and each model's license before installation. See [Choosing models](choosing-models.md) and [Execution providers](execution-providers.md).
