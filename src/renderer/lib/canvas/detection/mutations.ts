/** Detection mutations — delete / reorder / set text. */
import { state } from "../../state";
import { canvas } from "../index";
import { sidebar } from "../../sidebar";
import { history } from "../../history";
import { dialogueLayerForTextIdx, layerIdForTextIdx, textIdxForLayerId } from "./selection";
import { syncFormatBarFromSelection } from "../tools/text/format-bar";
import { finishPerspectiveEdit } from "../tools/text/perspective-editor";
import { invalidateLayout } from "../tools/text/layout";

// Deletion splices the array and re-renders: badge numbers (T1, B2, ...) are
// derived from array index, so they renumber automatically.

canvas.deleteTextDetection = function (idx: number): void {
  const page = state.getActivePage();
  if (!page || idx < 0 || idx >= page.textDetections.length) return;
  page._cleanOnlyProcessed = false;
  page._pipelineOcrDone = false;
  page._pipelineTranslationDone = false;
  page._pipelineInpaintDone = false;
  // Resolve before splice; detection indices shift after removal.
  const layer = dialogueLayerForTextIdx(page, idx);
  if (layer && state.editingPerspectiveLayerId === layer.id) finishPerspectiveEdit(true);
  const selectedFromDetection = page._selectedFromDetection === true;
  page.textDetections.splice(idx, 1);
  // Mirror deletion into the unified layer model
  if (layer) {
    const lIdx = page.layers.indexOf(layer);
    if (lIdx >= 0) page.layers.splice(lIdx, 1);
    if (page._expandedLayerId === layer.id) page._expandedLayerId = null;
    if (page._selectedLayerIds) {
      page._selectedLayerIds = page._selectedLayerIds.filter((x) => x !== layer.id);
    }
  }
  if (layer && page._selectedLayerId === layer.id) page._selectedLayerId = null;
  if (page._selectedLayerId === null && page._selectedLayerIds?.length) {
    page._selectedLayerId = page._selectedLayerIds[page._selectedLayerIds.length - 1];
  }
  if (page._selectedLayerIds?.length === 0) page._selectedLayerId = null;
  if (selectedFromDetection) page._selectedFromDetection = (page._selectedLayerIds?.length ?? 0) > 0;
  if (page._selectedTextIndices !== undefined) {
    page._selectedTextIndices = page._selectedTextIndices
      .filter((x) => x !== idx)
      .map((x) => (x > idx ? x - 1 : x))
      .filter((x) => x >= 0 && x < page.textDetections.length);
    if (page._selectedTextIndices.length === 0) {
      page._selectedTextIdx = null;
    } else if (
      page._selectedTextIdx === idx ||
      page._selectedTextIdx === null ||
      page._selectedTextIdx === undefined ||
      page._selectedTextIdx < 0 ||
      page._selectedTextIdx >= page.textDetections.length ||
      !page._selectedTextIndices.includes(page._selectedTextIdx > idx ? page._selectedTextIdx - 1 : page._selectedTextIdx)
    ) {
      page._selectedTextIdx = page._selectedTextIndices[page._selectedTextIndices.length - 1];
    } else if (page._selectedTextIdx > idx) {
      page._selectedTextIdx--;
    }
  } else if (page._selectedTextIdx === idx) {
    page._selectedTextIdx = null;
  } else if (page._selectedTextIdx !== null && page._selectedTextIdx > idx) {
    page._selectedTextIdx--;
  }
  if (selectedFromDetection && page._selectedLayerIds?.length) {
    const survivingIndices = page._selectedLayerIds
      .map((id) => textIdxForLayerId(page, id))
      .filter((selectedIdx): selectedIdx is number => selectedIdx !== null);
    if (survivingIndices.length) {
      page._selectedTextIndices = survivingIndices;
      if (!survivingIndices.includes(page._selectedTextIdx ?? -1)) {
        page._selectedTextIdx = survivingIndices[survivingIndices.length - 1];
      }
    }
  }
  canvas.render();
  syncFormatBarFromSelection();
  sidebar.render();
  history.snapshot();
};

canvas.deleteMultipleTextDetections = function (indices: number[]): void {
  const page = state.getActivePage();
  if (!page || !indices.length) return;
  page._cleanOnlyProcessed = false;
  page._pipelineOcrDone = false;
  page._pipelineTranslationDone = false;
  page._pipelineInpaintDone = false;

  const unique = Array.from(new Set(indices))
    .filter((i) => i >= 0 && i < page.textDetections.length)
    .sort((a, b) => b - a);

  const deleted = new Set(unique);
  if (state.editingPerspectiveLayerId && unique.some((idx) => dialogueLayerForTextIdx(page, idx)?.id === state.editingPerspectiveLayerId)) finishPerspectiveEdit(true);
  const oldSelectedTextIndices = page._selectedTextIndices ??
    (page._selectedTextIdx === null || page._selectedTextIdx === undefined
      ? []
      : [page._selectedTextIdx]);
  const selectedFromDetection = page._selectedFromDetection === true;
  const deletedLayerIds = new Set<string>();

  unique.forEach((idx) => {
    const layer = dialogueLayerForTextIdx(page, idx);
    page.textDetections.splice(idx, 1);
    if (layer) {
      deletedLayerIds.add(layer.id);
      const lIdx = page.layers.indexOf(layer);
      if (lIdx >= 0) page.layers.splice(lIdx, 1);
    }
  });

  const selectedIndices = oldSelectedTextIndices
    .filter((idx) => !deleted.has(idx))
    .map((idx) => idx - Array.from(deleted).filter((removed) => removed < idx).length)
    .filter((idx) => idx >= 0 && idx < page.textDetections.length);
  if (selectedIndices.length) {
    page._selectedTextIndices = selectedIndices;
    page._selectedTextIdx = selectedIndices[selectedIndices.length - 1];
    page._selectedLayerIds = selectedIndices
      .map((idx) => layerIdForTextIdx(page, idx))
      .filter((id): id is string => id !== null && page.layers.some((layer) => layer.id === id));
    page._selectedLayerId = page._selectedLayerIds[page._selectedLayerIds.length - 1] ?? null;
    page._selectedFromDetection = selectedFromDetection;
  } else {
    page._selectedTextIdx = null;
    page._selectedTextIndices = [];
    page._selectedLayerId = null;
    page._selectedLayerIds = [];
    page._selectedFromDetection = false;
  }
  if (page._expandedLayerId && deletedLayerIds.has(page._expandedLayerId)) {
    page._expandedLayerId = null;
  }

  canvas.render();
  syncFormatBarFromSelection();
  sidebar.render();
  history.snapshot();
};

/** dir: -1 moves up in reading order, +1 moves down */
canvas.moveTextDetection = function (idx: number, dir: number): void {
  const page = state.getActivePage();
  if (!page) return;
  const arr = page.textDetections;
  const next = idx + dir;
  if (idx < 0 || idx >= arr.length || next < 0 || next >= arr.length) return;
  const tmp = arr[idx];
  arr[idx] = arr[next];
  arr[next] = tmp;
  // Mirror reorder into the unified layer model — only when both slots are
  // dialogue layers (free-text layers live after the dialogue block).
  const layers = page.layers;
  const la = layers[idx];
  const lb = layers[next];
  if (la && la.type === "text-dialogue" && lb && lb.type === "text-dialogue") {
    layers[idx] = lb;
    layers[next] = la;
  }
  if (page._selectedTextIdx === idx) page._selectedTextIdx = next;
  else if (page._selectedTextIdx === next) page._selectedTextIdx = idx;
  canvas.render();
  sidebar.render();
  history.snapshot();
};

/** Set OCR/source text on a text detection (from sidebar inline editor) */
canvas.setTextDetectionText = function (idx: number, text: string): void {
  const page = state.getActivePage();
  if (!page || idx < 0 || idx >= page.textDetections.length) return;
  const det = page.textDetections[idx];
  if (det.text === text) return;
  det.text = text;
  page._pipelineTranslationDone = false;
  if (det.status === "auto") det.status = "adjusted";
  // Mirror into the unified layer model
  const layer = dialogueLayerForTextIdx(page, idx);
  if (layer) {
    invalidateLayout(layer);
    layer.source = text;
  }
  canvas._refreshTextGroup(idx);
  history.snapshot();
};
