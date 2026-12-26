/** Project types — save/open payloads. */
export interface ProjectMaskData {
  id: string;
  bbox: { x: number; y: number; w: number; h: number };
  sourceBox?: { x: number; y: number; w: number; h: number };
  sourceType?: string;
  kind?: "inpaint" | "generative-fill";
  prompt?: string;
  ownerId?: string;
  selectionShapes?: Array<
    | { kind: "rect"; x: number; y: number; w: number; h: number }
    | { kind: "polygon"; points: Array<{ x: number; y: number }> }
  >;
  imagePath: string;
  visible: boolean;
  opacity: number;
}

export interface ProjectPageData {
  fileName: string;
  filePath: string;
  sourceFolderName?: string;
  naturalWidth: number;
  naturalHeight: number;
  textDetections: unknown[];
  showDetBoxes?: boolean;
  layers: unknown[];
  inpaintMasks: ProjectMaskData[];
  agent?: { status?: "done" | "needs_review" | "failed"; notes: Array<{ regionId?: string; message: string }> };

  _pipelineDetectionDone?: boolean;
  _pipelineOcrDone?: boolean;
  _pipelineTranslationDone?: boolean;
  _pipelineInpaintDone?: boolean;
  _cleanOnlyProcessed?: boolean;
  _cleanOnlyDetectionDone?: boolean;
  cleanupMask?: {
    id: string;
    visible: boolean;
    opacity: number;
    imagePath: string | null;
  } | null;
  backgroundVisible: boolean;
  _zoomLevel?: number;
  _panX?: number;
  _panY?: number;
}

export interface ProjectSettingsData {
  provider?: string;
  targetLang?: string;
  llmBaseUrl?: string;
  llmModel?: string;
  llmInstruction?: string;
  openrouterModel?: string;
  grokModel?: string;
  geminiModel?: string;
}

export interface ProjectSavePayload {
  savePath: string | null;
  thumbnail?: Uint8Array;
  project: {
    activePageIdx: number | null;
    settings: ProjectSettingsData | null;
    pages: ProjectPageData[];
  };
}

export interface ProjectSaveResult {
  path: string | null;
  canceled: boolean;
}

export interface OpenProjectResult {
  projectPath: string;
  activePageIdx: number | null;
  settings: ProjectSettingsData | null;
  pages: ProjectPageData[];
}

export type DiscardChoice = "save" | "discard" | "cancel";
