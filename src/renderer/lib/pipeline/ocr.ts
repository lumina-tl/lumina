/** Lumina Pipeline — OCR (manga-ocr via Python backend) */
import { state } from "../state";
import * as i18n from "../i18n";
import { ui } from "../ui";
import { history } from "../history";
import { canvas } from "../canvas/index";
import { sidebar } from "../sidebar";
import { models } from "../models";
import { normalizeAutoText } from "./text-norm";
import { flushDetBboxes } from "../canvas/detection/groups";
import {
  alignDialogueLayerToDet,
  ensureDialogueLayerForTextIdx,
} from "../canvas/detection/selection";
import type { OcrResult } from "../../types";
import { intersectCrop, pipelineCrop } from "./crop-geometry";
import { log } from "../logger";

export interface PipelineStepInfo {
  current: number;
  total: number;
}

export const ocr = {
  /** Run OCR on all text detections of the active page */
  run: async function (stepInfo?: PipelineStepInfo): Promise<void> {
    const page = state.getActivePage();
    if (state.isRunning || !page) return;
    // Pull latest box geometry off the stage (move/resize) before cropping.
    flushDetBboxes();
    const indices = page.textDetections.map((d, i) => (!page.crop || intersectCrop(page, d.bbox)) ? i : -1).filter((i) => i >= 0);
    if (!indices.length) {
      ui.toast(i18n.t("toast.ocrNoText"), "warn");
      return;
    }

    state.isRunning = true;

    const btn = document.getElementById("btn-ocr") as HTMLButtonElement | null;
    if (btn) btn.disabled = true;

    const stepPrefix = stepInfo ? `[${stepInfo.current}/${stepInfo.total}] ` : "";
    const totalCount = indices.length;
    const loadingToast = ui.toast(
      `${stepPrefix}${i18n.t("toast.ocrProgress", { current: 0, total: totalCount })}`,
      "running",
      0,
    );

    try {
      const model = models.selectedModel("ocr") || "manga_ocr";
      log.debug(
        "fe",
        `ocr: start model=${model} boxes=${page.textDetections.length}`,
      );
      const result = await window.lumina.apiPostStream<{
        results?: OcrResult[];
        detail?: string;
      }>(
        "/ocr/stream",
        {
          imagePath: page.filePath,
          boxes: indices.map((i) => page.textDetections[i].bbox),
          ...(page.crop ? { crop: pipelineCrop(page) } : {}),
          model,
        },
        (p) => {
          ui.updateToast(
            loadingToast,
            `${stepPrefix}${i18n.t("toast.ocrProgress", { current: p.current, total: p.total })}`,
          );
        },
      );
      if (!result || !result.results)
        throw new Error(result?.detail || "OCR failed");

      log.debug("fe", `ocr: done ${(result.results || []).length} result(s)`);
      (result.results || []).forEach(function (r) {
        const text = normalizeAutoText(r.text || "");
        const index = indices[r.index];
        const det = page.textDetections[index];
        if (det) det.text = text;
        const layer = ensureDialogueLayerForTextIdx(page, index);
        if (layer) {
          layer.source = text;
          alignDialogueLayerToDet(page, index);
        }
      });
      page._pipelineOcrDone = true;
      page._pipelineTranslationDone = false;

      // Boxes stay visible after OCR (toggle in the header) — they only
      // disappear once inpainting produces masks.
      canvas.render();
      sidebar.render();
      history.snapshot();
      ui.dismissToast(loadingToast);
      ui.toast(
        i18n.t("toast.ocrDone", { count: (result.results || []).length }),
        "success",
        3000,
      );
    } catch (err) {
      log.error("fe", `OCR: ${err}`);
      ui.dismissToast(loadingToast);
      if (stepInfo) throw err;
      ui.toast((err as Error).message || i18n.t("toast.ocrFailed"), "error");
    } finally {
      state.isRunning = false;
      const btn2 = document.getElementById(
        "btn-ocr",
      ) as HTMLButtonElement | null;
      if (btn2) btn2.disabled = false;
    }
  },

  /** Run OCR on a subset of text detections (by index) — used by the box
   * context menu's "re-OCR" to re-run recognition on one box. Same endpoint
   * + layer mapping as run(); `modelId` overrides the selected OCR model. */
  runBoxes: async function (
    indices: number[],
    modelId?: string,
  ): Promise<void> {
    const page = state.getActivePage();
    if (!page || !indices.length || state.isRunning) return;
    flushDetBboxes();
    indices = indices.filter((i) => {
      const det = page.textDetections[i];
      return det && (!page.crop || !!intersectCrop(page, det.bbox));
    });
    const boxes = indices
      .map(function (i) {
        return page.textDetections[i];
      })
      .filter(Boolean)
      .map(function (d) {
        return d.bbox;
      });
    if (!boxes.length) return;

    // Snapshot of which detections we're OCR-ing so a mid-flight undo/redo
    // can't write text onto different boxes that now occupy those indices.
    const expectedIds = indices
      .map(function (i) {
        return page.textDetections[i]?.id;
      })
      .filter(Boolean);

    state.isRunning = true;
    const loadingToast = ui.toast(
      i18n.t("toast.ocrProgress", { current: 0, total: boxes.length }),
      "running",
      0,
    );

    try {
      const model = modelId || models.selectedModel("ocr") || "manga_ocr";
      log.debug("fe", `ocr boxes: start model=${model} indices=[${indices}]`);
      const result = await window.lumina.apiPostStream<{
        results?: OcrResult[];
        detail?: string;
      }>(
        "/ocr/stream",
        {
          imagePath: page.filePath,
          boxes: boxes,
          ...(page.crop ? { crop: pipelineCrop(page) } : {}),
          model,
        },
        (p) => {
          ui.updateToast(
            loadingToast,
            i18n.t("toast.ocrProgress", { current: p.current, total: p.total }),
          );
        },
      );
      if (!result || !result.results)
        throw new Error(result?.detail || "OCR failed");

      // Backend indexes results by request position — map back through the
      // original detection indices. Skip if the boxes changed under us.
      let intact = true;
      (result.results || []).forEach(function (r, k) {
        if (!intact) return;
        const k2 = typeof r.index === "number" ? r.index : k;
        const detIdx = indices[k2];
        const det = page.textDetections[detIdx];
        if (!det || det.id !== expectedIds[k2]) {
          intact = false;
          return;
        }
        const text = normalizeAutoText(r.text || "");
        det.text = text;
        const layer = ensureDialogueLayerForTextIdx(page, detIdx);
        if (layer) {
          layer.source = text;
          alignDialogueLayerToDet(page, detIdx);
        }
      });
      page._pipelineTranslationDone = false;

      canvas.render();
      sidebar.render();
      // Standalone edit — its own undo step restores the previous text.
      history.snapshot();
      ui.dismissToast(loadingToast);
      ui.toast(
        i18n.t("toast.ocrDone", { count: (result.results || []).length }),
        "success",
        3000,
      );
    } catch (err) {
      log.error("fe", `OCR boxes: ${err}`);
      ui.dismissToast(loadingToast);
      ui.toast((err as Error).message || i18n.t("toast.ocrFailed"), "error");
    } finally {
      state.isRunning = false;
    }
  },
};
