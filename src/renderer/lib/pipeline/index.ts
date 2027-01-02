/** Lumina Pipeline — Facade */
import * as storage from "../storage";
import { detection } from "./detection";
import { ocr } from "./ocr";
import { inpaint } from "./inpaint";
import { translate } from "./translate";
import { state } from "../state";
import { canvas } from "../canvas/index";
import * as i18n from "../i18n";
import { ui } from "../ui";
import { log } from "../logger";
import { history } from "../history";
import { project } from "../project";
import { getSavePath, isDirty } from "../project/dirty";
import type { PipelineStepInfo } from "./ocr";
import type { Page } from "../../types";
import { intersectCrop } from "./crop-geometry";

/* ── Pipeline Presets ── */

export type PresetId = "full" | "clean";

export interface PresetDef {
  id: PresetId;
  label: string;
}

export const PRESETS: PresetDef[] = [
  { id: "full", label: "Full Pipeline" },
  { id: "clean", label: "Clean Only" },
];

const PRESET_KEY = "lumina-pipeline-preset";
const MODE_KEY = "lumina-pipeline-mode";
export type PipelineMode = "single" | "batch";
let _pipelineRunning = false;

type PipelineStageKey =
  | "_pipelineDetectionDone"
  | "_pipelineOcrDone"
  | "_pipelineTranslationDone"
  | "_pipelineInpaintDone";

interface PipelineStage {
  key: PipelineStageKey;
  labelKey: string;
  run(stepInfo?: PipelineStepInfo): Promise<void>;
  hasWork?(page: Page): boolean;
}

const DETECTION_STAGE: PipelineStage = {
  key: "_pipelineDetectionDone",
  labelKey: "pipeline.stageDetection",
  run: detection.run,
};
const OCR_STAGE: PipelineStage = {
  key: "_pipelineOcrDone",
  labelKey: "pipeline.stageOcr",
  run: ocr.run,
  hasWork: (page) => page.textDetections.some((d) => !page.crop || !!intersectCrop(page, d.bbox)),
};
const TRANSLATION_STAGE: PipelineStage = {
  key: "_pipelineTranslationDone",
  labelKey: "pipeline.stageTranslation",
  run: translate.run,
  hasWork: (page) =>
    page.textDetections.some((d) => (d.text || "").trim().length > 0 && (!page.crop || !!intersectCrop(page, d.bbox))),
};
const INPAINT_STAGE: PipelineStage = {
  key: "_pipelineInpaintDone",
  labelKey: "pipeline.stageInpaint",
  run: inpaint.run,
  hasWork: (page) => page.textDetections.some((d) => !page.crop || !!intersectCrop(page, d.bbox)),
};

function inferPageStageState(page: Page): void {
  const detections = page.textDetections;
  const detectionDone = Boolean(
    page._cleanOnlyDetectionDone || detections.length > 0,
  );
  if (page._pipelineDetectionDone === undefined) {
    page._pipelineDetectionDone = detectionDone;
  }
  if (page._pipelineOcrDone === undefined) {
    page._pipelineOcrDone =
      detectionDone &&
      (detections.length === 0 ||
        detections.every((d) => Boolean(d.text?.trim())));
  }
  if (page._pipelineTranslationDone === undefined) {
    page._pipelineTranslationDone =
      detectionDone &&
      (detections.length === 0 ||
        detections.every(
          (d) => Boolean(d.text?.trim()) && Boolean(d.translated?.trim()),
        ));
  }
  if (page._pipelineInpaintDone === undefined) {
    page._pipelineInpaintDone = Boolean(
      page._cleanOnlyProcessed ||
        page.inpaintMasks.length > 0 ||
        (detectionDone && detections.length === 0),
    );
  }
}

function isPageCompletedForStages(
  page: Page,
  stages: PipelineStage[],
): boolean {
  inferPageStageState(page);
  return stages.every((stage) => {
    if (page[stage.key]) return true;
    return Boolean(
      page._pipelineDetectionDone && stage.hasWork && !stage.hasWork(page),
    );
  });
}

async function runPipelineForOpenPages(
  stages: PipelineStage[],
  pagesToProcess: Page[] = [...state.pages],
  skipCompleted = true,
): Promise<boolean> {
  if (
    _pipelineRunning ||
    state.isRunning ||
    state.isTranslating ||
    pagesToProcess.length === 0
  ) {
    return false;
  }
  _pipelineRunning = true;

  const pages = [...pagesToProcess];
  const originalPage = state.getActivePage();
  const runButton = document.getElementById(
    "btn-pipeline-all",
  ) as HTMLButtonElement | null;
  const wasRunButtonDisabled = runButton?.disabled ?? false;
  if (runButton) runButton.disabled = true;
  let failedStage: PipelineStage | null = null;

  try {
    for (const page of pages) {
      if (failedStage) break;
      const pageIndex = state.pages.indexOf(page);
      if (pageIndex < 0) continue;

      if (skipCompleted && isPageCompletedForStages(page, stages)) continue;

      await canvas.switchPage(pageIndex);
      const runStage = async (
        stage: PipelineStage,
        stepCurrent: number,
      ): Promise<boolean> => {
        if (skipCompleted && page[stage.key]) return true;
        if (stage.hasWork && !stage.hasWork(page)) {
          page[stage.key] = true;
          history.snapshotPage(page);
          return true;
        }
        page[stage.key] = false;
        try {
          await stage.run({ current: stepCurrent, total: stages.length });
        } catch (error) {
          page[stage.key] = false;
          log.error(
            "pipeline",
            `${i18n.t(stage.labelKey)} failed: ${error instanceof Error ? error.message : String(error)}`,
          );
          history.snapshotPage(page);
        }
        return Boolean(page[stage.key]);
      };

      for (let i = 0; i < stages.length; i++) {
        const stage = stages[i];
        const nextStage = stages[i + 1];
        if (
          stage === TRANSLATION_STAGE &&
          nextStage === INPAINT_STAGE
        ) {
          const [trOk, inpOk] = await Promise.all([
            runStage(stage, i + 1),
            runStage(nextStage, i + 2),
          ]);
          history.snapshotPage(page);
          if (!trOk) {
            failedStage = stage;
            break;
          }
          if (!inpOk) {
            failedStage = nextStage;
            break;
          }
          i++;
          continue;
        }
        const ok = await runStage(stage, i + 1);
        if (!ok) {
          failedStage = stage;
          break;
        }
        history.snapshotPage(page);
      }
    }
    if (failedStage) {
      ui.toast(
        i18n.t("pipeline.stopped", {
          stage: i18n.t(failedStage.labelKey),
        }),
        "error",
      );
    }
  } finally {
    try {
      const originalPageIndex = originalPage
        ? state.pages.indexOf(originalPage)
        : -1;
      if (originalPageIndex >= 0) await canvas.switchPage(originalPageIndex);
    } finally {
      if (runButton) runButton.disabled = wasRunButtonDisabled;
      _pipelineRunning = false;
    }
  }
  if (getSavePath()?.toLowerCase().endsWith(".lmi") && isDirty()) {
    const saved = await project.save({ silent: true });
    if (!saved) {
      ui.toast(i18n.t("pipeline.progressSaveError"), "error");
      return false;
    }
  }
  return failedStage === null;
}

/** Load saved preset (default: full). */
export function loadPreset(): PresetId {
  try {
    const raw = storage.getItem(PRESET_KEY);
    if (raw === "clean") return "clean";
  } catch {
    /* ignore */
  }
  return "full";
}

/** Persist preset selection. */
export function savePreset(id: PresetId): void {
  try {
    storage.setItem(PRESET_KEY, id);
  } catch {
    /* ignore */
  }
}

/** Load saved pipeline mode (default: single). */
export function loadMode(): PipelineMode {
  try {
    const raw = storage.getItem(MODE_KEY);
    if (raw === "batch") return "batch";
  } catch {
    /* ignore */
  }
  return "single";
}

/** Persist pipeline mode selection. */
export function saveMode(mode: PipelineMode): void {
  try {
    storage.setItem(MODE_KEY, mode);
  } catch {
    /* ignore */
  }
}

export const pipeline = {
  runDetection: detection.run,
  runOcr: ocr.run,
  async runTranslate(): Promise<void> {
    if (loadMode() === "single") {
      await translate.run();
      return;
    }
    const pages = state.pages.filter((page) =>
      page.textDetections.some((d) => (d.text || "").trim().length > 0 && (!page.crop || !!intersectCrop(page, d.bbox))),
    );
    if (!pages.length) {
      await translate.run();
      return;
    }
    await runPipelineForOpenPages([TRANSLATION_STAGE], pages, false);
  },
  runInpaint: inpaint.run,
  async runAll(): Promise<void> {
    await pipeline.runPreset("full");
  },
  /** Run the given preset by id. */
  async runPreset(
    id: PresetId,
    options?: { includeOcr?: boolean; mode?: PipelineMode },
  ): Promise<void> {
    const mode = options?.mode ?? loadMode();
    const active = state.getActivePage();
    const pagesToProcess =
      mode === "batch" ? [...state.pages] : active ? [active] : [];
    if (_pipelineRunning || state.isRunning || pagesToProcess.length === 0) {
      return;
    }

    const stages =
      id === "clean"
        ? options?.includeOcr
          ? [DETECTION_STAGE, OCR_STAGE, TRANSLATION_STAGE, INPAINT_STAGE]
          : [DETECTION_STAGE, INPAINT_STAGE]
        : [DETECTION_STAGE, OCR_STAGE, TRANSLATION_STAGE, INPAINT_STAGE];

    const allCompleted = pagesToProcess.every((page) =>
      isPageCompletedForStages(page, stages),
    );

    let skipCompleted = true;
    if (allCompleted) {
      const restart = await ui.confirm({
        title: i18n.t("pipeline.rerunTitle"),
        message: i18n.t("pipeline.rerunMessage"),
        confirmText: i18n.t("pipeline.rerunConfirm"),
        type: "info",
        icon: "rotate-ccw",
      });
      if (!restart) return;
      skipCompleted = false;
    }

    await runPipelineForOpenPages(stages, pagesToProcess, skipCompleted);
  },
};
