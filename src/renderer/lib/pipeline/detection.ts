/** Lumina Pipeline — Detection */
import { state } from "../state";
import * as i18n from "../i18n";
import { ui } from "../ui";
import { history } from "../history";
import { canvas } from "../canvas/index";
import { sidebar } from "../sidebar";
import { dialogueLayerForTextIdx, ensureDialogueLayers } from "../canvas/detection/selection";
import { models } from "../models";
import type { DetectResult, TextDetection } from "../../types";
import { sortReadingOrder } from "../utils/reading-order";
import { log } from "../logger";
import type { Page } from "../../types";
import type { PipelineStepInfo } from "./ocr";
import { intersectCrop, pipelineCrop } from "./crop-geometry";

function applyDetectionResult(page: Page, result: DetectResult): void {
  const sortedTexts = sortReadingOrder(
    (result.textDetections || []).map(
      (d, i): TextDetection => ({
        id: "text-" + i,
        bbox: Object.assign({}, d.bbox),
        type: d.type,
        confidence: d.confidence || 0,
        status: "auto",
        textColor: d.textColor,
        textAngle: d.textAngle,
      }),
    ),
  );
  const retained = page.crop ? page.textDetections.filter((d) => !intersectCrop(page, d.bbox)) : [];
  const retainedLayers = new Set(retained.map((d) => dialogueLayerForTextIdx(page, page.textDetections.indexOf(d))).filter((layer) => layer !== null));
  const usedIds = new Set(retained.map((d) => d.id));
  for (const det of sortedTexts) {
    let suffix = 0;
    while (usedIds.has(det.id)) det.id = `text-crop-${suffix++}`;
    usedIds.add(det.id);
  }
  page.textDetections = sortReadingOrder([...retained, ...sortedTexts]);
  page.maskPath = result.maskPath ?? null;
  page._selectedTextIdx = null;
  page._cleanOnlyProcessed = false;
  page._cleanOnlyDetectionDone = true;
  page._pipelineDetectionDone = true;
  page._pipelineOcrDone = false;
  page._pipelineTranslationDone = false;
  page._pipelineInpaintDone = false;

  // Drop stale dialogue layers before rebuilding them for the new detections.
  page.layers = page.layers.filter((layer) => layer.type !== "text-dialogue" || retainedLayers.has(layer));
  ensureDialogueLayers(page);
  page._selectedLayerId = null;
  page._expandedLayerId = null;
}

export const detection = {
  /** Run detection on active page */
  run: async function (stepInfo?: PipelineStepInfo): Promise<void> {
    const page = state.getActivePage();
    if (state.isRunning || !page) return;
    state.isRunning = true;

    const btn = document.getElementById(
      "btn-detect",
    ) as HTMLButtonElement | null;
    if (btn) {
      btn.disabled = true;
    }

    const stepPrefix = stepInfo ? `[${stepInfo.current}/${stepInfo.total}] ` : "";
    const isFirstRun = !state._modelLoaded;
    let loadingToast: ReturnType<typeof ui.toast> | null;
    if (isFirstRun) {
      loadingToast = ui.toast(
        `${stepPrefix}${i18n.t("toast.detectFirstRun")}`,
        "running",
        0,
      );
    } else {
      loadingToast = ui.toast(
        `${stepPrefix}${i18n.t("toast.detectRunning")}`,
        "running",
        0,
      );
    }

    try {
      const model = models.selectedModel("detect") || "rtdetr";
      log.debug("fe", `detect: start model=${model} page=${page.fileName}`);
      const result = await window.lumina.apiPost<DetectResult>("/detect", {
        imagePath: page.filePath,
        model,
        ...(page.crop ? { crop: pipelineCrop(page) } : {}),
      });
      if (!result || result.error)
        throw new Error(result?.detail || "Detection failed");

      applyDetectionResult(page, result);
      log.debug("fe", `detect: done texts=${page.textDetections.length}`);

      // Fresh boxes — make sure the overlay is visible on this page.
      page.showDetBoxes = true;
      if (state.getActivePage() === page) {
        canvas._clearGroups();
        canvas.render();
        sidebar.render();
      }

      state._modelLoaded = true;
      history.snapshotPage(page);
      ui.dismissToast(loadingToast);
      ui.toast(
        i18n.t("toast.detectDone", {
          texts: page.textDetections.length,
        }),
        "success",
        3000,
      );
    } catch (err) {
      log.error("fe", `Detection: ${err}`);
      ui.dismissToast(loadingToast);
      if (stepInfo) throw err;
      ui.toast((err as Error).message || i18n.t("toast.detectFailed"), "error");
    } finally {
      state.isRunning = false;
      const btn2 = document.getElementById(
        "btn-detect",
      ) as HTMLButtonElement | null;
      if (btn2) btn2.disabled = false;
    }
  },
};
