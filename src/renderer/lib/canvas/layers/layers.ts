/** Lumina Canvas — Unified layer operations (koharu-style panel) */
import { state } from "../../state";
import { canvas } from "../index";
import { invalidateComposite } from "../render";
import { sidebar } from "../../sidebar";
import { history } from "../../history";
import { tools } from "../../ui/tools";
import { textIdxForLayerId, applyTextSelection, ensureDialogueLayers } from "../detection/selection";
import { syncFormatBarFromSelection } from "../tools/text/format-bar";
import { finishPerspectiveEdit } from "../tools/text/perspective-editor";
import { reflowVerticalLayerBbox } from "../tools/text/vertical-reflow";
import {
  getEditingShapeId,
  isEditingShapePath,
  stopShapePathEdit,
} from "../tools/pen/direct-select";

import { defaultTypography, type Page, type PageLayer } from "../../../types";
import { selectRelatedMask } from "../../mask-relations";

interface LayerClipboard {
  sourcePage: Page;
  pasteCount: number;
  layers: PageLayer[];
}

let _clipboard: LayerClipboard | null = null;

function cloneImageCanvas(src: HTMLCanvasElement): HTMLCanvasElement {
  const c = document.createElement("canvas");
  c.width = src.width;
  c.height = src.height;
  c.getContext("2d")?.drawImage(src, 0, 0);
  return c;
}

function cloneLayerData(layer: PageLayer): PageLayer {
  const copy: PageLayer = {
    ...layer,
    locked: false,
    bbox: { ...layer.bbox },
    typography: { ...layer.typography },
    spans: layer.spans ? layer.spans.map((s) => ({ ...s })) : undefined,
    pathNodes: layer.pathNodes
      ? layer.pathNodes.map((n) => ({ ...n }))
      : undefined,
    shapeStyle: layer.shapeStyle ? { ...layer.shapeStyle } : undefined,
    imageAdjustments: layer.imageAdjustments ? structuredClone(layer.imageAdjustments) : undefined,
    imageOriginalTransform: layer.imageOriginalTransform ? structuredClone(layer.imageOriginalTransform) : undefined,
  };
  if (layer.type === "image" && layer.imageCanvas instanceof HTMLCanvasElement) {
    copy.imageCanvas = cloneImageCanvas(layer.imageCanvas);
  }
  return copy;
}

function getSelectedLayerIds(page: {
  _selectedLayerId: string | null;
  _selectedLayerIds?: string[];
}): string[] {
  if (page._selectedLayerIds && page._selectedLayerIds.length > 0) {
    return page._selectedLayerIds;
  }
  return page._selectedLayerId ? [page._selectedLayerId] : [];
}

canvas.copySelectedLayers = function (): void {
  const page = state.getActivePage();
  if (!page) return;
  const ids = new Set(getSelectedLayerIds(page));
  if (ids.size === 0) return;
  const selected = page.layers.filter((l) => ids.has(l.id));
  if (selected.length === 0) return;
  _clipboard = {
    sourcePage: page,
    pasteCount: 0,
    layers: selected.map(cloneLayerData),
  };
  void window.lumina.writeLayerClipboard(
    selected.map((layer) => layer.translation || layer.source || "").filter(Boolean).join("\n"),
  );
};

canvas.cutSelectedLayers = function (): void {
  const page = state.getActivePage();
  if (!page) return;
  const ids = getSelectedLayerIds(page);
  if (ids.length === 0) return;
  canvas.copySelectedLayers();
  canvas.deleteMultipleLayers(ids);
};

canvas.pasteExternalImage = function (dataUrl: string): void {
  const page = state.getActivePage();
  if (!page || !dataUrl.startsWith("data:image/")) {
    return;
  }
  const image = new Image();
  image.onload = async () => {
    const activePage = state.getActivePage();
    if (!activePage || !image.naturalWidth || !image.naturalHeight) {
      return;
    }
    const imageCanvas = document.createElement("canvas");
    imageCanvas.width = image.naturalWidth;
    imageCanvas.height = image.naturalHeight;
    imageCanvas.getContext("2d")?.drawImage(image, 0, 0);
    const blob = await new Promise<Blob | null>((resolve) =>
      imageCanvas.toBlob(resolve, "image/png"),
    );
    if (!blob) {
      return;
    }
    let saved: { path: string };
    try {
      saved = await window.lumina.writeTempPng({
      data: new Uint8Array(await blob.arrayBuffer()),
      subdir: "layers",
        name: `pasted-${Date.now()}`,
      });
    } catch {
      return;
    }
    const id = `image-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const layer: PageLayer = {
      id,
      type: "image",
      bbox: {
        x: Math.round((activePage.naturalWidth - image.naturalWidth) / 2),
        y: Math.round((activePage.naturalHeight - image.naturalHeight) / 2),
        w: image.naturalWidth,
        h: image.naturalHeight,
      },
      typography: defaultTypography(),
      visible: true,
      opacity: 1,
      imageCanvas,
      imagePath: saved.path,
      name: "Pasted image",
    };
    activePage.layers = [layer, ...activePage.layers];
    tools.setActive("select");
    canvas.selectLayer(id);
    history.snapshot();
  };
  image.src = dataUrl;
};

canvas.pasteLayers = function (): void {
  const page = state.getActivePage();
  if (!page || !_clipboard || _clipboard.layers.length === 0) return;

  const samePage = page === _clipboard.sourcePage;
  const offset = samePage ? 16 * (++_clipboard.pasteCount) : 0;

  const pasted: PageLayer[] = _clipboard.layers.map((src) => {
    const copy = cloneLayerData(src);
    copy.id = `${copy.type}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    // Detach dialogue link on paste so target page detections are never overwritten.
    if (copy.type === "text-dialogue") {
      copy.type = "text-free";
    }

    const oldX = copy.bbox.x;
    const oldY = copy.bbox.y;
    let nx = oldX + offset;
    let ny = oldY + offset;
    if (page.naturalWidth > 0 && page.naturalHeight > 0) {
      const maxX = Math.max(0, page.naturalWidth - copy.bbox.w);
      const maxY = Math.max(0, page.naturalHeight - copy.bbox.h);
      nx = Math.max(0, Math.min(maxX, nx));
      ny = Math.max(0, Math.min(maxY, ny));
    }
    const dx = nx - oldX;
    const dy = ny - oldY;
    copy.bbox.x = nx;
    copy.bbox.y = ny;

    if (copy.pathNodes && (dx !== 0 || dy !== 0)) {
      copy.pathNodes = copy.pathNodes.map((n) => ({
        x: n.x + dx,
        y: n.y + dy,
        inX: n.inX !== undefined ? n.inX + dx : undefined,
        inY: n.inY !== undefined ? n.inY + dy : undefined,
        outX: n.outX !== undefined ? n.outX + dx : undefined,
        outY: n.outY !== undefined ? n.outY + dy : undefined,
      }));
    }
    return copy;
  });

  page.layers = [...pasted, ...page.layers];
  tools.setActive("select");
  canvas.selectMultipleLayers(pasted.map((l) => l.id));
  history.snapshot();
};

function _findLayer(
  page: { layers: Array<{ id: string }> } | null,
  id: string | null,
): number {
  if (!page || !id) return -1;
  return page.layers.findIndex(function (l) {
    return l.id === id;
  });
}

canvas.selectLayer = function (
  id,
  opts?: { toggle?: boolean; range?: boolean; origin?: "canvas" | "sidebar" },
): void {
  const page = state.getActivePage();
  if (!page) return;
  if (state.editingPerspectiveLayerId && (id !== state.editingPerspectiveLayerId || opts?.toggle || opts?.range)) finishPerspectiveEdit();
  page._selectedFromDetection = false;
  page._selectedFromSidebar = opts?.origin === "sidebar";

  if (id === null) {
    if (opts?.origin !== "sidebar") page._selectedMaskId = null;
    page._selectedLayerId = null;
    page._selectedLayerIds = [];
    page._expandedLayerId = null;
    page._selectedTextIdx = null;
    page._selectedTextIndices = [];
    if (isEditingShapePath()) stopShapePathEdit();
    canvas.render();
    applyTextSelection(null);
    syncFormatBarFromSelection();
    if (sidebar && sidebar.render) sidebar.render();
    return;
  }

  let ids = page._selectedLayerIds
    ? [...page._selectedLayerIds]
    : page._selectedLayerId
      ? [page._selectedLayerId]
      : [];

  if (opts?.toggle) {
    if (ids.includes(id)) {
      ids = ids.filter((x) => x !== id);
    } else {
      ids.push(id);
    }
  } else if (opts?.range && page._selectedLayerId) {
    const fromIdx = page.layers.findIndex((l) => l.id === page._selectedLayerId);
    const toIdx = page.layers.findIndex((l) => l.id === id);
    if (fromIdx >= 0 && toIdx >= 0) {
      const start = Math.min(fromIdx, toIdx);
      const end = Math.max(fromIdx, toIdx);
      ids = page.layers.slice(start, end + 1).map((l) => l.id);
    } else {
      ids = [id];
    }
  } else {
    ids = [id];
  }

  page._selectedLayerIds = ids;
  page._selectedLayerId = ids.length > 0 ? ids[ids.length - 1] : null;
  if (isEditingShapePath() && page._selectedLayerId !== getEditingShapeId()) {
    stopShapePathEdit();
  }
  if (!ids.includes(page._expandedLayerId || "")) {
    page._expandedLayerId = null;
  }

  // Mirror to detection indices
  const indices: number[] = [];
  ids.forEach((lid) => {
    const dIdx = textIdxForLayerId(page, lid);
    if (dIdx !== null) indices.push(dIdx);
  });
  page._selectedTextIndices = indices;
  page._selectedTextIdx =
    indices.length > 0 ? indices[indices.length - 1] : null;
  if (opts?.origin !== "sidebar")
    selectRelatedMask(page, page._selectedLayerId ? textIdxForLayerId(page, page._selectedLayerId) : null);

  canvas.render();
  applyTextSelection(page._selectedTextIdx);
  syncFormatBarFromSelection();
  if (sidebar && sidebar.render) sidebar.render();
};

canvas.selectMultipleLayers = function (ids: string[]): void {
  if (state.editingPerspectiveLayerId && (ids.length !== 1 || ids[0] !== state.editingPerspectiveLayerId)) finishPerspectiveEdit();
  const page = state.getActivePage();
  if (!page) return;

  const validIds = Array.from(new Set(ids)).filter((id) =>
    page.layers.some((l) => l.id === id),
  );
  page._selectedFromDetection = false;
  page._selectedFromSidebar = false;
  page._selectedLayerIds = validIds;
  page._selectedLayerId =
    validIds.length > 0 ? validIds[validIds.length - 1] : null;
  if (!validIds.includes(page._expandedLayerId || "")) {
    page._expandedLayerId = null;
  }

  const indices: number[] = [];
  validIds.forEach((lid) => {
    const dIdx = textIdxForLayerId(page, lid);
    if (dIdx !== null) indices.push(dIdx);
  });
  page._selectedTextIndices = indices;
  page._selectedTextIdx =
    indices.length > 0 ? indices[indices.length - 1] : null;
  selectRelatedMask(page, page._selectedLayerId ? textIdxForLayerId(page, page._selectedLayerId) : null);

  canvas.render();
  applyTextSelection(page._selectedTextIdx);
  syncFormatBarFromSelection();
  if (sidebar && sidebar.render) sidebar.render();
};

canvas.expandLayer = function (id): void {
  const page = state.getActivePage();
  if (!page) return;
  page._expandedLayerId = id;
  if (sidebar && sidebar.render) sidebar.render();
};

canvas.setLayerText = function (id, field, text): void {
  const page = state.getActivePage();
  const i = _findLayer(page, id);
  if (!page || i < 0) return;
  const layer = page.layers[i];
  if (field === "source") {
    layer.source = text;
    page._pipelineTranslationDone = false;
  } else {
    layer.translation = text;
    reflowVerticalLayerBbox(layer, page);
  }
  // Mirror to parallel detection model
  if (layer.type === "text-dialogue") {
    const detIdx = textIdxForLayerId(page, id);
    if (detIdx !== null && detIdx < page.textDetections.length) {
      const det = page.textDetections[detIdx];
      if (det) {
        if (field === "source") det.text = text;
        else det.translated = text;
      }
    }
  }
  canvas.render();
  history.snapshot();
};

canvas.toggleLayerVisible = function (id): void {
  if (state.editingPerspectiveLayerId === id) finishPerspectiveEdit();
  const page = state.getActivePage();
  const i = _findLayer(page, id);
  if (!page || i < 0) return;
  page.layers[i].visible = !page.layers[i].visible;
  canvas.render();
  sidebar.render();
  history.snapshot();
};

// Virtual "Dialogues" row — one toggle that flips every dialogue layer.
canvas.toggleAllDialogues = function (): void {
  const page = state.getActivePage();
  if (!page) return;
  const dialogues = page.layers.filter((layer) => layer.type === "text-dialogue");
  if (dialogues.length === 0) return;
  if (dialogues.some((layer) => layer.id === state.editingPerspectiveLayerId)) finishPerspectiveEdit();
  const show = !dialogues.some((layer) => layer.visible);
  dialogues.forEach((layer) => {
    layer.visible = show;
  });
  canvas.render();
  sidebar.render();
  history.snapshot();
};

// Virtual "Mask" row — one toggle that flips every inpaint patch at once.
canvas.toggleAllMasks = function (): void {
  const page = state.getActivePage();
  if (!page || page.inpaintMasks.length === 0) return;
  const show = !page.inpaintMasks.some((m) => m.visible);
  page.inpaintMasks.forEach((m) => {
    m.visible = show;
  });
  invalidateComposite(page.fileName);
  canvas.render();
  sidebar.render();
  history.snapshot();
};

// Virtual "Background" row — the imported page image itself.
canvas.toggleBackgroundVisible = function (): void {
  const page = state.getActivePage();
  if (!page) return;
  page.backgroundVisible = !page.backgroundVisible;
  invalidateComposite(page.fileName);
  canvas.render();
  sidebar.render();
  history.snapshot();
};

canvas.toggleLayerLocked = function (id): void {
  if (state.editingPerspectiveLayerId === id) finishPerspectiveEdit();
  const page = state.getActivePage();
  const i = _findLayer(page, id);
  if (!page || i < 0) return;
  const layer = page.layers[i];
  layer.locked = !layer.locked;
  if (layer.locked && isEditingShapePath(id)) {
    stopShapePathEdit();
  }
  canvas.render();
  sidebar.render();
  history.snapshot();
};

canvas.deleteLayer = function (id): void {
  const page = state.getActivePage();
  const i = _findLayer(page, id);
  if (!page || i < 0) return;
  const layer = page.layers[i];
  if (layer.locked) return;
  if (state.editingPerspectiveLayerId === id) finishPerspectiveEdit(true);
  const detIdx = textIdxForLayerId(page, id);
  page.layers.splice(i, 1);
  // Mirror deletion into the parallel detection model
  if (
    layer.type === "text-dialogue" &&
    detIdx !== null &&
    detIdx < page.textDetections.length
  ) {
    page.textDetections.splice(detIdx, 1);
    if (page._selectedTextIdx === detIdx) page._selectedTextIdx = null;
    else if (page._selectedTextIdx !== null && page._selectedTextIdx > detIdx)
      page._selectedTextIdx--;
  }
  const oldFromDetection = page._selectedFromDetection;
  const oldSelectedLayerId = page._selectedLayerId;
  const selectedLayerIds = page._selectedLayerIds
    ? page._selectedLayerIds.filter((selectedId) => selectedId !== id)
    : oldSelectedLayerId
      ? [oldSelectedLayerId].filter((selectedId) => selectedId !== id)
      : [];
  page._selectedLayerIds = selectedLayerIds;
  if (oldSelectedLayerId === id) {
    page._selectedLayerId = selectedLayerIds[selectedLayerIds.length - 1] ?? null;
    page._expandedLayerId = null;
  } else if (!oldSelectedLayerId) {
    page._selectedLayerId = selectedLayerIds[selectedLayerIds.length - 1] ?? null;
  }
  if (selectedLayerIds.length === 0) page._selectedFromDetection = false;
  else page._selectedFromDetection = oldFromDetection;
  canvas.render();
  syncFormatBarFromSelection();
  sidebar.render();
  history.snapshot();
};

canvas.deleteMultipleLayers = function (ids): void {
  const page = state.getActivePage();
  if (!page || !ids.length) return;

  const toDelete = new Set(
    ids.filter((id) => {
      const l = page.layers.find((x) => x.id === id);
      return l && !l.locked;
    }),
  );
  if (toDelete.size === 0) return;
  if (state.editingPerspectiveLayerId && toDelete.has(state.editingPerspectiveLayerId)) finishPerspectiveEdit(true);
  // Find all detection indices to remove
  const detIndicesToRemove: number[] = [];
  page.layers.forEach((l) => {
    if (toDelete.has(l.id) && l.type === "text-dialogue") {
      const dIdx = textIdxForLayerId(page, l.id);
      if (dIdx !== null) detIndicesToRemove.push(dIdx);
    }
  });

  page.layers = page.layers.filter((l) => !toDelete.has(l.id));

  detIndicesToRemove
    .sort((a, b) => b - a)
    .forEach((dIdx) => {
      if (dIdx >= 0 && dIdx < page.textDetections.length) {
        page.textDetections.splice(dIdx, 1);
      }
    });

  page._selectedLayerId = null;
  page._selectedLayerIds = [];
  page._selectedFromDetection = false;
  page._expandedLayerId = null;
  page._selectedTextIdx = null;
  page._selectedTextIndices = [];

  canvas.render();
  sidebar.render();
  history.snapshot();
};

canvas.moveLayerTo = function (id, insertAt): void {
  const page = state.getActivePage();
  const from = _findLayer(page, id);
  if (!page || from < 0) return;
  const layer = page.layers[from];

  if (layer.type === "image" || layer.type === "shape") {
    const to = Math.max(0, Math.min(page.layers.length, insertAt));
    if (to === from || to === from + 1) return;
    page.layers.splice(from, 1);
    const insert = from < to ? to - 1 : to;
    page.layers.splice(insert, 0, layer);
    canvas.render();
    sidebar.render();
    history.snapshot();
    return;
  }

  if (layer.type === "text-dialogue") {
    const fromDetection = textIdxForLayerId(page, id);
    if (fromDetection === null) return;
    const clampedInsertAt = Math.max(0, Math.min(page.layers.length, insertAt));
    const targetSlot = page.layers
      .slice(0, clampedInsertAt)
      .filter((item) => item.type === "text-dialogue").length;
    const destination =
      targetSlot > fromDetection ? targetSlot - 1 : targetSlot;
    if (destination === fromDetection) return;
    const [detection] = page.textDetections.splice(fromDetection, 1);
    page.textDetections.splice(destination, 0, detection);
    ensureDialogueLayers(page);
    if (page._selectedLayerIds?.length) {
      page._selectedTextIndices = page._selectedLayerIds
        .map((lid) => textIdxForLayerId(page, lid))
        .filter((idx): idx is number => idx !== null);
    }
    if (page._selectedLayerId) {
      const syncedIdx = textIdxForLayerId(page, page._selectedLayerId);
      if (syncedIdx !== null) page._selectedTextIdx = syncedIdx;
    }
    canvas.render();
    sidebar.render();
    history.snapshot();
    return;
  }

  // Clamp the insertion point to the layer's type group.
  let groupStart = -1;
  let groupEnd = -1;
  page.layers.forEach(function (l, i) {
    if (l.type === layer.type) {
      if (groupStart < 0) groupStart = i;
      groupEnd = i;
    }
  });
  if (groupStart < 0) return;
  const to = Math.max(groupStart, Math.min(groupEnd + 1, insertAt));
  if (to === from || to === from + 1) return; // no-op

  page.layers.splice(from, 1);
  const insert = from < to ? to - 1 : to;
  page.layers.splice(insert, 0, layer);

  canvas.render();
  sidebar.render();
  history.snapshot();
};

