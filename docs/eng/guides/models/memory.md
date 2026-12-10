# Memory management

Loaded models use system RAM and, where supported, GPU VRAM. Lumina monitors resource use and may unload inactive models when memory pressure rises. An unloaded model remains installed; Lumina can load it again when needed.

Set **Model RAM target** in **Settings → General** to change the system-memory budget used for model management. The default is 8 GB and the minimum is 4 GB. This is a management target, not a guarantee that a model will fit in available RAM or GPU VRAM.

If inference runs out of memory, close other demanding applications, lower the target or select a smaller model, and consider CPU execution if GPU memory is the constraint. Large optional models such as FLUX.2 Klein need substantial disk space and hardware resources. See [Choosing models](choosing-models.md) and [Execution providers](execution-providers.md).
