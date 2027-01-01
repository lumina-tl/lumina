/** Select action — convert selection(s) to text detection. */
import { state } from "../../../../state";
import { history } from "../../../../history";
import { canvas } from "../../../index";
import { sidebar } from "../../../../sidebar";
import { defaultTypography, loadGlobalTypography } from "../../../../../types";
import type { PageLayer, TextDetection } from "../../../../../types";
import { selections, clearSelections, shapeAABB, isHoleShape } from "../shared";
import { refreshOverlay } from "../render";
import { hideContextBar } from "../context-bar";
import { sortReadingOrder } from "../../../../utils/reading-order";
import { dialogueLayerForTextIdx } from "../../../detection/selection";
import { selectRelatedMask } from "../../../../mask-relations";

export function toDetection(): void {
  const page = state.getActivePage();
  if (!page) return;
  const selList = selections.slice();
  if (!selList.length) return;
  const wasCleanOnlyProcessed = page._cleanOnlyProcessed === true;

  const newDetectionIds: string[] = [];
  selList.forEach(function (s) {
    // Merged (Shift) or carved (Alt) selections hold several pieces —
    // convert each piece to its own detection so one box lands per bubble.
    s.shapes.forEach(function (shape) {
      // Hole loops (a carved-out region fully inside another piece) render
      // as an inner outline but must NOT become their own detection.
      if (isHoleShape(s.shapes, shape)) return;
      const bbox = shapeAABB(shape);
      const x = Math.max(0, Math.round(bbox.x));
      const y = Math.max(0, Math.round(bbox.y));
      const x2 = Math.min(page.naturalWidth, Math.round(bbox.x + bbox.w));
      const y2 = Math.min(page.naturalHeight, Math.round(bbox.y + bbox.h));
      if (x2 - x < 6 || y2 - y < 6) return; // too small to be useful

      const idx = page.textDetections.length;
      const det: TextDetection = {
        id: "text-manual-" + Date.now() + "-" + idx,
        bbox: { x: x, y: y, w: x2 - x, h: y2 - y },
        confidence: 0,
        status: "adjusted",
        visible: wasCleanOnlyProcessed ? true : undefined,
        type: "text_free",
      };
      page.textDetections.push(det);
      newDetectionIds.push(det.id);
      page._cleanOnlyProcessed = false;
      page._cleanOnlyDetectionDone = true;
      page._pipelineDetectionDone = true;
      page._pipelineOcrDone = false;
      page._pipelineTranslationDone = false;
      page._pipelineInpaintDone = false;

      const layer: PageLayer = {
        id: "layer-dialogue-" + Date.now() + "-" + idx,
        detectionId: det.id,
        type: "text-dialogue",
        bbox: { x: x, y: y, w: x2 - x, h: y2 - y },
        source: "",
        translation: "",
        typography: Object.assign(defaultTypography(), loadGlobalTypography()),
        visible: true,
        opacity: 1,
      };
      page.layers.push(layer);
    });
  });

  if (!newDetectionIds.length) return;

  const otherLayers = page.layers.filter((layer) => layer.type !== "text-dialogue");
  const pairs = page.textDetections.map((det, idx) => ({
    det,
    layer: dialogueLayerForTextIdx(page, idx),
    bbox: det.bbox,
  }));
  const sortedPairs = sortReadingOrder(pairs);
  page.textDetections = sortedPairs.map((pair) => pair.det);
  page.layers = sortedPairs
    .flatMap((pair) => pair.layer ? [pair.layer] : [])
    .concat(otherLayers);

  const firstNewId = newDetectionIds[0] ?? null;
  page._selectedTextIdx = firstNewId
    ? page.textDetections.findIndex(function (d) {
        return d.id === firstNewId;
      })
    : null;
  page._selectedFromDetection = true;
  selectRelatedMask(page, page._selectedTextIdx);
  page._selectedLayerId =
    page._selectedTextIdx === null
      ? null
      : (dialogueLayerForTextIdx(page, page._selectedTextIdx)?.id ?? null);
  if (wasCleanOnlyProcessed) {
    page.textDetections.forEach((detection) => {
      if (!newDetectionIds.includes(detection.id)) detection.visible = false;
    });
    page.showDetBoxes = true;
  } else {
    page.showDetBoxes = true;
  }
  canvas.render();
  sidebar.render();
  history.snapshot();

  // Keep the rectangle/lasso tool active so another manual box can be drawn.
  clearSelections();
  refreshOverlay();
  hideContextBar();
}
