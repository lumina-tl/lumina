"""Shared Pydantic schemas for request/response models."""
from __future__ import annotations

from pydantic import BaseModel, Field


class MemoryBudgetRequest(BaseModel):
    ramGb: float = Field(ge=4)


class Bbox(BaseModel):
    x: int
    y: int
    w: int
    h: int


class InpaintBox(Bbox):
    type: str | None = None


class TextDetection(BaseModel):
    bbox: Bbox
    type: str  # "text_bubble" | "text_free"
    confidence: float
    textColor: str | None = None  # dominant glyph color of the box (#rrggbb)
    textAngle: float | None = None  # text slant in degrees, [-45, 45]; 0 = horizontal


class BubbleDetection(BaseModel):
    bbox: Bbox
    confidence: float


# NOTE: bubbleDetections are kept in the API response for future use, but the
# Electron frontend currently IGNORES them — OCR, translation, and inpainting
# all operate on textDetections only. Do not add FE features that depend on
# bubbles without revisiting this decision.


class DetectRequest(BaseModel):
    imagePath: str
    model: str = "rtdetr"
    crop: Bbox | None = None


class DetectResponse(BaseModel):
    textDetections: list[TextDetection]
    bubbleDetections: list[BubbleDetection] = []
    # Full-page binary text mask (model-produced, rfdetr_seg only). When
    # present, /inpaint uses it instead of the heuristic Otsu masking.
    maskPath: str | None = None


class OcrRequest(BaseModel):
    imagePath: str
    boxes: list[Bbox]
    model: str = "manga_ocr"
    crop: Bbox | None = None


class OcrResult(BaseModel):
    index: int
    text: str


class OcrResponse(BaseModel):
    results: list[OcrResult]


class TranslateConfig(BaseModel):
    provider: str  # "custom" | "openrouter" | "grok" | "gemini"
    targetLang: str = "en"
    apiKey: str | None = None
    llmBaseUrl: str | None = None
    llmApiKey: str | None = None
    llmModel: str | None = None
    llmInstruction: str | None = None
    openrouterApiKey: str | None = None
    openrouterModel: str | None = None
    grokApiKey: str | None = None
    grokModel: str | None = None
    geminiApiKey: str | None = None
    geminiModel: str | None = None


class TranslateRequest(BaseModel):
    texts: list[str]
    config: TranslateConfig
    # Optional per-text continuity context, aligned with texts by index
    previousLines: list[str] | None = None
    # Optional per-text segment type (text_bubble/text_free/...), aligned by index
    types: list[str] | None = None
    # Optional full page context (e.g. for single-line retranslate)
    pageContext: str | None = None


class TranslateResult(BaseModel):
    index: int
    text: str


class TranslateResponse(BaseModel):
    results: list[TranslateResult]


class InpaintRequest(BaseModel):
    imagePath: str
    boxes: list[InpaintBox]
    model: str = "lama"
    # Optional full-page binary text mask from /detect — skips Otsu masking
    maskPath: str | None = None
    variant: int = Field(default=1, ge=0, le=5)
    forceAi: bool = False
    crop: Bbox | None = None


class InpaintPatch(BaseModel):
    bbox: Bbox
    imagePath: str
    sourceBox: Bbox | None = None
    sourceType: str | None = None


class InpaintResponse(BaseModel):
    patches: list[InpaintPatch]


class GenerativeFillRequest(BaseModel):
    imagePath: str
    boxes: list[Bbox] = Field(min_length=1, max_length=32)
    prompt: str = Field(min_length=1, max_length=2000)
    model: str = "flux_2_klein_4b"
    cloud: dict | None = None
    crop: Bbox | None = None

class GenerativeFillResult(BaseModel):
    bbox: Bbox
    imagePath: str

class GenerativeFillResponse(BaseModel):
    results: list[GenerativeFillResult]

class ModelInfo(BaseModel):
    id: str  # registered model id
    name: str  # display name
    kind: str  # "detect" | "ocr" | "inpaint" | "generative_fill"
    status: str = "ready"  # "ready" | "dev" — dev = in development, still usable
    ready: bool
    size: int | None = None  # bytes of installed weights; None if not installed
    download_size: int | None = None  # estimated total bytes from public metadata
    prefer: str | None = None  # EP preference ("auto" | "cuda" | "cpu"); None = multi-session/composite


class ModelStatus(BaseModel):
    cached: bool
    models: list[ModelInfo] = []


class ModelDownloadRequest(BaseModel):
    # Empty = download every missing model. Otherwise only these ids
    # ("detect", "ocr", or inpaint registry keys like "lama").
    models: list[str] = []


class ModelDeleteRequest(BaseModel):
    modelId: str = ""


class DeviceConfigureRequest(BaseModel):
    # False → force CPU (LUMINA_EP=cpu); True → clear override (auto).
    useGpu: bool


class CpuMetrics(BaseModel):
    percent: float = 0.0


class MemoryMetrics(BaseModel):
    used: float = 0.0
    total: float = 0.0
    percent: float = 0.0
    device: str | None = None


class LoadedModelItem(BaseModel):
    id: str
    name: str


class LoadedModelsMetrics(BaseModel):
    count: int = 0
    loaded: list[str] = []
    items: list[LoadedModelItem] = []


class UnloadModelsRequest(BaseModel):
    modelId: str | None = None


class SystemResourcesResponse(BaseModel):
    cpu: CpuMetrics
    ram: MemoryMetrics
    vram: MemoryMetrics | None = None
    models: LoadedModelsMetrics

