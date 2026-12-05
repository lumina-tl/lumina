"""FLUX.2 Klein 4B ONNX model files."""
MODEL_ID = "flux_2_klein_4b"
NAME = "FLUX.2 Klein 4B (ONNX int4)"
MODEL_DIR_NAME = "FLUX.2-klein-4B-ONNX"
MODEL_HUB_ID = "moonbox-dev/FLUX.2-klein-4B-ONNX"
PREFER = "cuda"
GRAPH_FILES = [
    "int4/text_encoder/model.onnx",
    "int4/text_encoder/model.onnx.data",
    "int4/transformer/model.onnx",
    "int4/transformer/model.onnx.data",
    "int4/vae_encoder/model.onnx",
    "int4/vae_encoder/model.onnx.data",
    "int4/vae_decoder/model.onnx",
    "int4/vae_decoder/model.onnx.data",
]
REQUIRED_FILES = GRAPH_FILES + [
    "tokenizer/tokenizer.json",
    "scheduler/scheduler_config.json",
    "vae/config.json",
]
SIDECAR_STATS = "vae_normalization_stats.npz"
BASE_HUB_ID = "black-forest-labs/FLUX.2-klein-4B"
DOWNLOAD_FILES = [
    (MODEL_HUB_ID, file)
    for file in GRAPH_FILES + ["LICENSE.md"]
] + [
    (BASE_HUB_ID, file)
    for file in [
        "tokenizer/tokenizer.json",
        "scheduler/scheduler_config.json",
        "vae/config.json",
    ]
]
