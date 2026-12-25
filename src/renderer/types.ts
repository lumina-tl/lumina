import * as storage from "./lib/storage";

/* ── Lumina Shared Types ── */

// IPC contract types — single source of truth in src/shared/bridge.ts
export type {
  DeviceInfo,
  DownloadProgress,
  FontInfo,
  LuminaAPI,
  ModelCheck,
  ModelInfo,
  ModelsPathState,
  DiscardChoice,
  OpenProjectResult,
  ProjectMaskData,
  ProjectPageData,
  ProjectSavePayload,
  ProjectSaveResult,
  ProjectSettingsData,
  RecentEntry,
  RecentKind,
  RecentsData,
  RuntimeInfo,
  RuntimeProgress,
  RuntimeState,
} from "../shared/bridge";

export type DetectionStatus = "auto" | "adjusted" | "rejected";

export type TextType = "bubble" | "text_bubble" | "text_free" | string;

export interface BBox {
  x: number;
  y: number;
  w: number;
  h: number;
  /** Clockwise degrees the box is rotated on the page (0 = axis-aligned).
   *  Optional for backward compatibility with older .lmi files. */
  rotation?: number;
}

export interface BaseDetection {
  id: string;
  bbox: BBox;
  confidence: number;
  status: DetectionStatus;
}

export interface TextDetection extends BaseDetection {
  /** Whether this detection overlay is visible after an inpaint pass. */
  visible?: boolean;
  /** True after this detection has received an inpaint patch. */
  inpainted?: boolean;
  type?: TextType;
  /** OCR result (Japanese) — empty until OCR runs */
  text?: string;
  /** Translation result — empty until translate runs */
  translated?: string;
  /** Dominant glyph color of the box (#rrggbb) from the detect step */
  textColor?: string;
  /** Text slant in degrees, [-45, 45]; 0 = horizontal (from the detect step) */
  textAngle?: number;
}

/* ── Unified layer model (koharu-style) ──
 * Detection results become text-dialogue layers; the text tool creates
 * text-free layers. Rendered over the original page image (mask layers sit
 * between background and text).
 */
export type LayerType =
  | "text-dialogue"
  | "text-free"
  | "cleanup"
  | "image"
  | "shape";

export interface PathNode {
  x: number;
  y: number;
  inX?: number;
  inY?: number;
  outX?: number;
  outY?: number;
}

export type StrokeDashPreset = "solid" | "dashed" | "dotted" | "dash-dot";
export type StrokeLineCap = "round" | "butt" | "square";
export type StrokeLineJoin = "round" | "miter" | "bevel";

export interface ShapeStyle {
  fill: string | null;
  stroke: string | null;
  strokeWidth: number;
  strokeDash?: StrokeDashPreset;
  lineCap?: StrokeLineCap;
  lineJoin?: StrokeLineJoin;
}

export type GradientStyle = "linear" | "radial" | "reflected";

export interface GradientStop {
  offset: number;
  color: string;
}

export interface Typography {
  fontFamily: string | null; // null = default
  fontSize: number | null; // null = auto-fit to bbox
  fontWeight: number; // 100-900
  fontStyle: "normal" | "italic";
  align: "left" | "center" | "right";
  /** Vertical anchor inside the box — default middle (legacy layout). */
  verticalAlign: "top" | "middle" | "bottom";
  color: string; // hex
  strokeColor: string | null; // outline, null = off
  strokeWidth: number;
  gradientEnabled: boolean;
  gradientStart: string;
  gradientEnd: string;
  gradientStyle?: GradientStyle;
  gradientAngle?: number;
  gradientStops?: GradientStop[] | null;
  outerGlowEnabled?: boolean;
  outerGlowColor?: string;
  outerGlowOpacity?: number;
  outerGlowSpread?: number;
  outerGlowSize?: number;
  /** Clockwise degrees, 0 = horizontal (auto-detected from original text) */
  rotation: number;
}

export function defaultTypography(): Typography {
  return {
    fontFamily: null,
    fontSize: null,
    fontWeight: 400,
    fontStyle: "normal",
    align: "center",
    verticalAlign: "middle",
    color: "#111111",
    strokeColor: null,
    strokeWidth: 0,
    gradientEnabled: false,
    gradientStart: "#111111",
    gradientEnd: "#e94560",
    gradientStyle: "linear",
    gradientAngle: 90,
    gradientStops: null,
    outerGlowEnabled: false,
    outerGlowColor: "#63e6ff",
    outerGlowOpacity: 0.75,
    outerGlowSpread: 2,
    outerGlowSize: 12,
    rotation: 0,
  };
}

/* ── Global type defaults (Photoshop-style) ──
 * The TypeSection is always active: with no layer selected it edits these
 * global defaults, which new text layers inherit. Persisted to localStorage.
 * Selecting a layer switches the panel back to per-layer editing (override).
 */
const GLOBAL_TYPE_KEY = "lumina-global-type";

export function loadGlobalTypography(): Typography {
  try {
    const raw = storage.getItem(GLOBAL_TYPE_KEY);
    if (raw) {
      const t = Object.assign(defaultTypography(), JSON.parse(raw));
      t.fontSize = null; // session-only — always start with auto-fit
      return t;
    }
  } catch {
    /* corrupted — fall through */
  }
  return defaultTypography();
}

export function saveGlobalTypography(t: Typography): void {
  try {
    // fontSize is session-only — exclude from persistence so it resets to auto on restart.
    const copy = Object.assign({}, t, { fontSize: null });
    storage.setItem(GLOBAL_TYPE_KEY, JSON.stringify(copy));
  } catch {
    /* storage full/blocked — non-fatal */
  }
}

export interface TextStyleSpan {
  start: number; // 0-based character start index
  end: number; // 0-based character end index (exclusive)
  color?: string;
  fontFamily?: string | null;
  fontSize?: number | null;
  fontWeight?: number;
  fontStyle?: "normal" | "italic";
}

export interface CurvePoint { x: number; y: number }
export interface ImageAdjustments {
  basic: { exposure: number; brightness: number; contrast: number; saturation: number };
  color: { enabled: boolean; temperature: number; tint: number; hue: number };
  curves: { enabled: boolean; rgb: CurvePoint[]; r: CurvePoint[]; g: CurvePoint[]; b: CurvePoint[] };
}
export type ImageBlendMode = "normal" | "multiply" | "screen" | "overlay" | "darken" | "lighten" | "color-dodge" | "color-burn" | "hard-light" | "soft-light" | "difference" | "exclusion" | "hue" | "saturation" | "color" | "luminosity";

export interface PageLayer {
  id: string;
  /** Stable link from a dialogue layer to its text detection. */
  detectionId?: string;
  type: LayerType;
  kind?: "generative-fill";
  selectionShapes?: Array<
    | { kind: "rect"; x: number; y: number; w: number; h: number }
    | { kind: "polygon"; points: Array<{ x: number; y: number }> }
  >;
  bbox: BBox;
  /** OCR source text (dialogue layers) */
  source?: string;
  /** Translated text — rendered on canvas when present */
  translation?: string;
  typography: Typography;
  visible: boolean;
  locked?: boolean;
  opacity: number; // 0-1
  /** Result of the last auto-fit — drives the "needs review" badge */
  fitStatus?: "ok" | "overflow-tolerated" | "forced-minimum";
  autoFit?: boolean;
  /** Wrap policy, independent of automatic font sizing; absent uses legacy autoFit behavior. */
  wrapMode?: "bubble" | "box";
  /** Wrap width preserved after fitting the box to text (image-space px) */
  wrapWidth?: number;
  /** Explicit rendered line breaks preserved by proportional transforms. */
  layoutLines?: string[];
  /** Character-level style overrides (multi-color, multi-font) */
  spans?: TextStyleSpan[];
  mirror?: "horizontal" | "vertical";
  /** Four normalized perspective corners in clockwise order from top-left. */
  perspective?: [[number, number], [number, number], [number, number], [number, number]];
  /** Cutout/image canvas for foreground occlusion layers */
  imageCanvas?: HTMLCanvasElement;
  imageAdjustments?: ImageAdjustments;
  blendMode?: ImageBlendMode;
  imageFlipX?: boolean;
  imageFlipY?: boolean;
  imageOriginalTransform?: { bbox: BBox; rotation: number; mirror?: "horizontal" | "vertical" };
  imagePath?: string;
  imageMissing?: boolean;
  name?: string;
  /** Vector path nodes & style for shape layers */
  pathNodes?: PathNode[];
  pathClosed?: boolean;
  shapeStyle?: ShapeStyle;
}

export interface InpaintMask {
  id: string;
  /** Patch bbox in original-image pixel coords */
  bbox: BBox;
  /** Original text box and class used to generate this patch. */
  sourceBox?: BBox;
  sourceType?: string;
  kind?: "inpaint" | "generative-fill";
  prompt?: string;
  ownerId?: string;
  selectionShapes?: Array<
    | { kind: "rect"; x: number; y: number; w: number; h: number }
    | { kind: "polygon"; points: Array<{ x: number; y: number }> }
  >;
  /** Absolute path to the RGBA patch PNG (RGB=result, A=feathered mask) */
  imagePath: string;
  visible: boolean;
  opacity: number; // 0-1
  /** Loaded patch image (runtime only — not serialized in history) */
  image?: HTMLImageElement | HTMLCanvasElement;
}

/** Full-page raster paint layer (brush/eraser/bucket). One per page,
 * same size as the original image. Composite order: bg → inpaint masks →
 * cleanup → text. Serialized by path; the canvas itself is runtime-only. */
export interface CleanupMask {
  id: string;
  visible: boolean;
  opacity: number; // 0-1
  /** Abs path of the cleanup PNG (versioned per stroke-end), null while empty */
  imagePath: string | null;
  /** Runtime paint surface at natural size — not serialized */
  cleanupCanvas?: HTMLCanvasElement;
  /** True once the runtime canvas matches imagePath (hydrate/commit done).
   * Runtime-only — export skips the PNG reload when set. */
  _hydrated?: boolean;
}

export interface Page {
  filePath: string;
  fileName: string;
  /** Source folder name for keeping folder imports grouped on export. */
  sourceFolderName?: string;
  /** Decoded page bitmap — null while unloaded (see pageImages.ts LRU).
   *  Only the active page (and a small cache) holds a decoded image. */
  image: HTMLImageElement | null;
  /** Small strip thumbnail (data URL), generated once on first decode. */
  _thumbnail?: string;
  agent?: { status?: "done" | "needs_review" | "failed"; notes: Array<{ regionId?: string; message: string }> };
  naturalWidth: number;
  naturalHeight: number;
  textDetections: TextDetection[];
  /** Unified editable layers (derived from detections + text tool) */
  layers: PageLayer[];
  /** Inpaint patches — composited over the original image, one per mask layer */
  inpaintMasks: InpaintMask[];
  /** Per-stage workflow completion markers; omitted for new/unprocessed pages. */
  _pipelineDetectionDone?: boolean;
  _pipelineOcrDone?: boolean;
  _pipelineTranslationDone?: boolean;
  _pipelineInpaintDone?: boolean;
  /** Clean Only completion state; undefined supports older project files. */
  _cleanOnlyProcessed?: boolean;
  /** Detection has completed for the current Clean Only pass. */
  _cleanOnlyDetectionDone?: boolean;
  /** Full-page raster paint layer (brush/eraser/bucket), null = not created */
  cleanupMask: CleanupMask | null;
  /** Full-page binary text mask from /detect — passed to /inpaint to skip Otsu */
  maskPath?: string | null;
  /** Original image visibility (the background layer in the Layers tab) */
  backgroundVisible: boolean;
  _selectedTextIdx: number | null;
  _selectedTextIndices?: number[];
  _selectedFromDetection?: boolean;
  _selectedFromSidebar?: boolean;
  /** Selected layer id in the unified layer model */
  _selectedLayerId: string | null;
  _selectedLayerIds?: string[];
  /** Expanded layer id — drives inline editor visibility (double-click to expand) */
  _expandedLayerId: string | null;
  /** Selected mask row id (expand reveal opacity/delete) */
  _selectedMaskId: string | null;
  /** Per-page detection box visibility — defaults to true when unset */
  showDetBoxes?: boolean;
  /** Per-page viewport — each page keeps its own zoom/pan */
  _zoomLevel?: number;
  _panX?: number;
  _panY?: number;
}

export type ToolId =
  | "select"
  | "lasso"
  | "rect"
  | "pen"
  | "text"
  | "brush"
  | "clone-stamp"
  | "eraser"
  | "bucket"
  | "eyedropper";

/** Response shape from POST /detect */
export interface DetectResult {
  textDetections?: Array<{
    bbox: BBox;
    type?: TextType;
    confidence?: number;
    textColor?: string;
    textAngle?: number;
  }>;
  /** Full-page binary text mask (model-produced, rfdetr_seg only) */
  maskPath?: string | null;
  error?: string;
  detail?: string;
}

/** One entry of POST /ocr response */
export interface OcrResult {
  index: number;
  text: string;
}
