/** Lumina Pipeline — OCR (manga-ocr via Python backend) */
import { state } from "../state";
import * as i18n from "../i18n";
import { ui } from "../ui";
import { history } from "../history";
import { canvas } from "../canvas/index";
import { sidebar } from "../sidebar";
import { models } from "../models";
import { flushDetBboxes } from "../canvas/detection/groups";
import { log } from "../logger";
import { ocrPageCore } from "./mcp-cores";

export interface PipelineStepInfo {
  current: number;
  total: number;
}

export const ocr = {
  /** Run OCR on all text detections of the active page */
  run: async function (stepInfo?: PipelineStepInfo): Promise<void> {
    const page = state.getActivePage();
    if (state.isRunning || !page) return;
    if (!page.textDetections.length) {
      ui.toast(i18n.t("toast.ocrNoText"), "warn");
      return;
    }
    // Pull latest box geometry off the stage (move/resize) before cropping.
    flushDetBboxes();

    state.isRunning = true;

    const btn = document.getElementById("btn-ocr") as HTMLButtonElement | null;
    if (btn) btn.disabled = true;

    const stepPrefix = stepInfo ? `[${stepInfo.current}/${stepInfo.total}] ` : "";
    const totalCount = page.textDetections.length;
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
      const results = await ocrPageCore(page, page.textDetections.map((_d, index) => index));
      log.debug("fe", `ocr: done ${results.length} result(s)`);
      page._pipelineOcrDone = true;
      page._pipelineTranslationDone = false;

      // Boxes stay visible after OCR (toggle in the header) — they only
      // disappear once inpainting produces masks.
      canvas.render();
      sidebar.render();
      history.snapshotPage(page);
      ui.dismissToast(loadingToast);
      ui.toast(
        i18n.t("toast.ocrDone", { count: results.length }),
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
    // Snapshot of which detections we're OCR-ing so a mid-flight undo/redo
    // can't write text onto different boxes that now occupy those indices.
    const expectedIds = indices
      .map(function (i) {
        return page.textDetections[i]?.id;
      })
      .filter(Boolean);

    state.isRunning = true;
    const loadingToast = ui.toast(
      i18n.t("toast.ocrProgress", { current: 0, total: indices.length }),
      "running",
      0,
    );

    try {
      log.debug("fe", `ocr boxes: start model=${modelId || "selected"} indices=[${indices}]`);
      const results = await ocrPageCore(page, indices, modelId);
      const result = { results };

      // Backend indexes results by request position — map back through the
      // original detection indices. Skip if the boxes changed under us.
      const intact = indices.every((detIdx, index) => page.textDetections[detIdx]?.id === expectedIds[index]);
      if (!intact) throw new Error("OCR cancelled because page regions changed during the request");
      page._pipelineTranslationDone = false;

      canvas.render();
      sidebar.render();
      // Standalone edit — its own undo step restores the previous text.
      history.snapshotPage(page);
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
