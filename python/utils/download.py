"""Shared model-download cancellation."""

import threading

# Hugging Face public tree API, main revision, checked 2027-01-01.
# Exact configured paths make missing or changed files safely unknown.
_FILE_SIZES = {
    ("ogkalu/comic-text-and-bubble-detector", "detector.onnx"): 168481531,
    ("Kiznavierr/koharu-layout-rfdetr-seg-2xl-1152-onnx-fp16", "koharu-layout-rfdetr-seg-2xl-1152-fp16.onnx"): 74471165,
    ("opencv/inpainting_lama", "inpainting_lama_2025jan.onnx"): 92591623,
    ("mayocream/lama-manga-onnx", "lama-manga.onnx"): 207482644,
    ("mayocream/manga-ocr-onnx", "encoder_model.onnx"): 343454249,
    ("mayocream/manga-ocr-onnx", "decoder_model.onnx"): 117480262,
    ("mayocream/manga-ocr-onnx", "vocab.txt"): 30216,
    ("mayocream/manga-ocr-onnx", "preprocessor_config.json"): 376,
    ("mayocream/manga-ocr-onnx", "config.json"): 77161,
    ("mayocream/manga-ocr-onnx", "generation_config.json"): 273,
    ("mayocream/manga-ocr-onnx", "special_tokens_map.json"): 132,
    ("mayocream/manga-ocr-onnx", "tokenizer_config.json"): 1520,
    ("PaddlePaddle/PP-OCRv6_medium_rec_onnx", "inference.onnx"): 76554979,
    ("PaddlePaddle/PP-OCRv6_medium_rec_onnx", "inference.yml"): 150580,
    ("genshiai-daichi/baberu-ocr", "onnx/vision_int4.onnx"): 52293486,
    ("genshiai-daichi/baberu-ocr", "onnx/decoder_prefill_int8.onnx"): 35133596,
    ("genshiai-daichi/baberu-ocr", "onnx/decoder_step_int8.onnx"): 34715466,
    ("genshiai-daichi/baberu-ocr", "tokenizer/vocab.json"): 130761,
    ("Kellenok/anglenet", "anglenet_v0_1_distill_64x64.onnx"): 2102682,
    ("moonbox-dev/FLUX.2-klein-4B-ONNX", "int4/text_encoder/model.onnx"): 3126339,
    ("moonbox-dev/FLUX.2-klein-4B-ONNX", "int4/text_encoder/model.onnx.data"): 2353571840,
    ("moonbox-dev/FLUX.2-klein-4B-ONNX", "int4/transformer/model.onnx"): 4853673,
    ("moonbox-dev/FLUX.2-klein-4B-ONNX", "int4/transformer/model.onnx.data"): 2483447808,
    ("moonbox-dev/FLUX.2-klein-4B-ONNX", "int4/vae_encoder/model.onnx"): 511862,
    ("moonbox-dev/FLUX.2-klein-4B-ONNX", "int4/vae_encoder/model.onnx.data"): 68847360,
    ("moonbox-dev/FLUX.2-klein-4B-ONNX", "int4/vae_decoder/model.onnx"): 654486,
    ("moonbox-dev/FLUX.2-klein-4B-ONNX", "int4/vae_decoder/model.onnx.data"): 99235584,
    ("moonbox-dev/FLUX.2-klein-4B-ONNX", "LICENSE.md"): 9584,
    ("black-forest-labs/FLUX.2-klein-4B", "tokenizer/tokenizer.json"): 11422654,
    ("black-forest-labs/FLUX.2-klein-4B", "scheduler/scheduler_config.json"): 486,
    ("black-forest-labs/FLUX.2-klein-4B", "vae/config.json"): 821,
}


def estimated_download_size(files: list[tuple[str, str]]) -> int | None:
    """Total snapshot size, or unknown if any configured file lacks metadata."""
    if not files or any(file not in _FILE_SIZES for file in files):
        return None
    return sum(_FILE_SIZES[file] for file in files)


class DownloadCancelled(Exception):
    """Raised by download loops when the user cancels the download."""


_cancel_event = threading.Event()


def cancel() -> None:
    """Request cancellation of the in-flight download batch."""
    _cancel_event.set()


def reset() -> None:
    """Clear any pending cancel request (called before a new batch)."""
    _cancel_event.clear()


def is_cancelled() -> bool:
    """True while a cancel has been requested and not yet reset."""
    return _cancel_event.is_set()
