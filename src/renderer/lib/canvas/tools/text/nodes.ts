/** Text Tool — node lifecycle & event wiring (called from render.ts) */
import Konva from "konva";
import { state } from "../../../state";
import { selectRelatedMask } from "../../../mask-relations";
import { log } from "../../../logger";
import { canvas } from "../../index";
import { collectCandidates, findSnap, hideSmartGuides, showSmartGuides, SMART_GUIDE_THRESHOLD } from "../../smart-guides";
import { sidebar } from "../../../sidebar";
import { history } from "../../../history";
import { tools } from "../../../ui/tools";
import {
  layerTextNodes,
  isEditing,
  stageToImg,
  getEditingLayerId,
} from "./shared";

// Manual double-click detection. selectLayer() full-renders, which destroys
// the node mid-gesture and breaks Konva's native dblclick — a timestamp
// check in the click handler is immune to that.
const _lastClickAt: Record<string, number> = {};
let _multiDragStarts: Map<Konva.Node, { x: number; y: number }> | null = null;
let _dragPointerStart: { x: number; y: number } | null = null;
let _singleDragStart: { x: number; y: number } | null = null;
import { makeNode, makeImageLayerNode, makeShapeLayerNode } from "./node-factory";
import { startShapePathEdit } from "../pen/direct-select";
import {
  textIdxForLayerId,
  applyTextSelection,
} from "../../detection/selection";
import {
  syncTransformerSelection,
  onNodeTransformEnd,
  resetTransformer,
  getTransformer,
  getTransformers,
  updatePerspectiveSelections,
} from "./transformer";
import { getEditor } from "./shared";
import { syncFormatBarFromSelection } from "./format-bar";
import {
  startEdit,
  refreshEditingState,
  restoreEditorSelection,
} from "./editor";
import { contextMenu, type MenuItem } from "../../../ui/context-menu";
import { translate } from "../../../pipeline/translate";
import { addPerspectiveImage } from "./perspective";
import { beginPerspectiveEdit, finishPerspectiveEdit, setPerspectivePreviewFactory } from "./perspective-editor";
import * as i18n from "../../../i18n";

setPerspectivePreviewFactory((layer) => layer.type === "image" ? makeImageLayerNode(layer) : layer.type === "shape" ? makeShapeLayerNode(layer) : makeNode(layer, layer.translation || layer.source || ""), () => sidebar.render());

function paintBlocked(): boolean {
  return ["brush", "clone-stamp", "eraser", "bucket", "eyedropper"].includes(state.activeTool);
}

/** Rebuild all layer text nodes on stage (one Konva.Text per layer). */
export function renderLayerTextNodes(): void {
  const konvaLayer = canvas.getLayer();
  const page = state.getActivePage();
  layerTextNodes.forEach(function (n) {
    n.destroy();
  });
  layerTextNodes.length = 0;
  resetTransformer();
  if (!konvaLayer || !page) return;

  (page.layers || [])
    .slice()
    .reverse()
    .forEach(function (lay) {
      if (!lay.visible) return;
      let node: Konva.Group;
      if (lay.type === "image") {
        node = makeImageLayerNode(lay);
      } else if (lay.type === "shape") {
        node = makeShapeLayerNode(lay);
      } else {
        if (lay.type === "text-dialogue") {
          const detIdx = textIdxForLayerId(page, lay.id);
          const detection = detIdx === null ? null : page.textDetections[detIdx];
          if (!detection?.inpainted) return;
        }
        const text = lay.translation || lay.source || "";
        if (!text) return;
        node = makeNode(state.editingPerspectiveLayerId === lay.id ? { ...lay, bbox: { ...lay.bbox }, typography: { ...lay.typography } } : lay, text);
      }
      if (lay.locked) {
        node.draggable(false);
      }
      node.on("contextmenu", function (e) {
        log.debug("fe", `Layer context menu hit: ${lay.id}, target=${e.target.name()}`);
        e.cancelBubble = true;
        e.evt.preventDefault();
        if (isEditing() || paintBlocked()) return;
        if (lay.locked) {
          contextMenu.show(e.evt.clientX, e.evt.clientY, [
            {
              label: i18n.t("ctx.unlock"),
              action: () => canvas.toggleLayerLocked(lay.id),
            },
          ]);
          return;
        }
        const page = state.getActivePage();
        if (!page) return;
        const selectedIds = page._selectedLayerIds || [];
        if (!selectedIds.includes(lay.id)) canvas.selectLayer(lay.id);
        const ids = selectedIds.includes(lay.id) ? selectedIds : [lay.id];
        const selectedLayers = ids
          .map((id) => page.layers.find((layer) => layer.id === id))
          .filter((layer): layer is (typeof page.layers)[number] => !!layer);
        const single = selectedLayers.length === 1 ? selectedLayers[0] : null;
        const items: MenuItem[] = [
          { label: i18n.t("ctx.cut"), action: () => canvas.cutSelectedLayers() },
          { label: i18n.t("ctx.copy"), action: () => canvas.copySelectedLayers() },
          { label: i18n.t("ctx.duplicate"), action: () => { canvas.copySelectedLayers(); canvas.pasteLayers(); } },
          { label: i18n.t("ctx.delete"), danger: true, action: () => canvas.deleteMultipleLayers(ids) },
        ];
        if (single) {
          items.push(
            {
              label: i18n.t(
                single.perspective
                  ? state.editingPerspectiveLayerId === single.id
                    ? "ctx.donePerspective"
                    : "ctx.perspective"
                  : "ctx.perspective",
              ),
              separatorBefore: true,
              action: () => {
                if (state.editingPerspectiveLayerId === single.id) {
                  finishPerspectiveEdit();
                } else {
                  beginPerspectiveEdit(single);
                }
              },
            },
            ...(single.perspective
              ? [{
                  label: i18n.t("ctx.resetPerspective"),
                  action: () => {
                    if (state.editingPerspectiveLayerId === single.id) finishPerspectiveEdit(true);
                    delete single.perspective;
                    canvas.render();
                    history.snapshot();
                  },
                }]
              : []),
            { label: single.visible ? i18n.t("ctx.hide") : i18n.t("ctx.show"), separatorBefore: true, action: () => canvas.toggleLayerVisible(single.id) },
            { label: single.locked ? i18n.t("ctx.unlock") : i18n.t("ctx.lock"), action: () => canvas.toggleLayerLocked(single.id) },
            { label: i18n.t("ctx.bringForward"), separatorBefore: true, action: () => { const index = page.layers.findIndex((layer) => layer.id === single.id); if (index > 0) canvas.moveLayerTo(single.id, index - 1); } },
            { label: i18n.t("ctx.sendBackward"), action: () => { const index = page.layers.findIndex((layer) => layer.id === single.id); if (index < page.layers.length - 1) canvas.moveLayerTo(single.id, index + 2); } },
          );
          if (single.type === "text-dialogue" || single.type === "text-free") {
            items.push({
              label: i18n.t("ctx.mirrorText"),
              separatorBefore: true,
              children: [
                {
                  label: i18n.t("ctx.mirrorHorizontal"),
                  checked: single.mirror === "horizontal",
                  action: () => {
                    if (single.mirror === "horizontal") delete single.mirror;
                    else single.mirror = "horizontal";
                    canvas.render();
                    history.snapshot();
                  },
                },
                {
                  label: i18n.t("ctx.mirrorVertical"),
                  checked: single.mirror === "vertical",
                  action: () => {
                    if (single.mirror === "vertical") delete single.mirror;
                    else single.mirror = "vertical";
                    canvas.render();
                    history.snapshot();
                  },
                },
              ],
            });
            if (single.mirror) {
              items.push({
                label: i18n.t("ctx.undoMirror"),
                action: () => {
                  delete single.mirror;
                  canvas.render();
                  history.snapshot();
                },
              });
            }
            items.push(
              { label: i18n.t("ctx.editText"), separatorBefore: true, action: () => { if (state.activeTool !== "text") tools.setActive("text"); startEdit(single.id); canvas.expandLayer(single.id); } },
              { label: i18n.t("ctx.copyText"), action: () => { void navigator.clipboard.writeText(single.translation || single.source || ""); } },
            );
            if (single.type === "text-dialogue" && !single.locked && single.source?.trim() && textIdxForLayerId(page, single.id) !== null) {
              items.push({ label: i18n.t("layers.retranslate"), action: () => { void translate.retranslateLayer(single.id); } });
            }
          }
        }
        contextMenu.show(e.evt.clientX, e.evt.clientY, items);
      });
      node.on("click tap", function (e) {
        e.cancelBubble = true;
        if (lay.locked || isEditing()) return;
        // Paint tools own the pointer — brush/eraser/bucket/eyedropper must
        // never select text layers underneath.
        const t = state.activeTool;
        if (
          t === "brush" ||
          t === "clone-stamp" ||
          t === "eraser" ||
          t === "bucket" ||
          t === "eyedropper"
        )
          return;
        const now = Date.now();
        if (now - (_lastClickAt[lay.id] || 0) < 350) {
          delete _lastClickAt[lay.id];
          if (lay.type === "shape") {
            startShapePathEdit(lay.id);
          } else if (lay.type !== "image") {
            // Double-click → edit in place (switching to the text tool first).
            if (state.activeTool !== "text") tools.setActive("text");
            startEdit(lay.id);
            // Also expand the sidebar editor for this layer.
            canvas.expandLayer(lay.id);
          }
          return;
        }
        _lastClickAt[lay.id] = now;
        // Click = select (shows transform handles).
        const isToggle = !!(
          e.evt &&
          (e.evt.shiftKey || e.evt.ctrlKey || e.evt.metaKey)
        );
        canvas.selectLayer(lay.id, { toggle: isToggle });
        syncTransformerSelection();
        canvas.getLayer()?.draw();
      });
      node.on("dragstart", function () {
        const pointer = node.getStage()?.getPointerPosition();
        _dragPointerStart = pointer ? { x: pointer.x, y: pointer.y } : null;
        _singleDragStart = { x: node.x(), y: node.y() };
        const page = state.getActivePage();
        if (page) {
          page._selectedFromDetection = false;
          page._selectedFromSidebar = false;
        }
        const selIds =
          page?._selectedLayerIds && page._selectedLayerIds.length > 0
            ? page._selectedLayerIds
            : page?._selectedLayerId
              ? [page._selectedLayerId]
              : [];
        if (!selIds.includes(lay.id)) {
          // Select without canvas.selectLayer() so canvas.render() doesn't
          // destroy this Konva.Group mid-drag.
          if (page) {
            page._selectedFromDetection = false;
            page._selectedFromSidebar = false;
            page._selectedLayerIds = [lay.id];
            page._selectedLayerId = lay.id;
            page._expandedLayerId = null;
            const dIdx = textIdxForLayerId(page, lay.id);
            page._selectedTextIndices = dIdx !== null ? [dIdx] : [];
            page._selectedTextIdx = dIdx;
            selectRelatedMask(page, dIdx);
            applyTextSelection(dIdx);
          }
          syncTransformerSelection();
          sidebar.render();
        }
        const activeSelIds = page?._selectedLayerIds || [lay.id];
        const selectedNodes = activeSelIds
          .map((id) => layerTextNodes.find((n) => n.getAttr("layerId") === id))
          .filter((n): n is Konva.Group => !!n);

        if (selectedNodes.length > 1 && selectedNodes.includes(node)) {
          _multiDragStarts = new Map();
          selectedNodes.forEach((n) => {
            _multiDragStarts!.set(n, { x: n.x(), y: n.y() });
          });
        } else {
          _multiDragStarts = null;
        }
      });
      node.on("dragmove", function () {
        const pointer = node.getStage()?.getPointerPosition();
        const pointerStart = _dragPointerStart;
        const singleStart = _singleDragStart;
        const rawDelta = pointer && pointerStart
          ? { x: pointer.x - pointerStart.x, y: pointer.y - pointerStart.y }
          : { x: node.x() - (singleStart?.x ?? node.x()), y: node.y() - (singleStart?.y ?? node.y()) };
        const starts = _multiDragStarts;
        const moving = starts ? [...starts.keys()] : [node];
        const startFor = (n: Konva.Node) => starts?.get(n) ?? singleStart ?? { x: n.x(), y: n.y() };
        const currentPage = state.getActivePage();
        if (currentPage) {
          const movingNodes = moving;
          const selectedIds = movingNodes.map((n) => (n as Konva.Node).getAttr("layerId") as string);
          const sr = canvas.getScaleRatio();
          const movingRects = movingNodes.map((n) => {
            const start = startFor(n);
            const img = stageToImg(start.x + rawDelta.x, start.y + rawDelta.y);
            return { x: img.x, y: img.y, w: (n.width() * Math.abs(n.scaleX())) / sr, h: (n.height() * Math.abs(n.scaleY())) / sr };
          });
          const snap = findSnap(movingRects, collectCandidates(currentPage, { layerIds: new Set(selectedIds) }), SMART_GUIDE_THRESHOLD / (sr || 1));
          movingNodes.forEach((n) => {
            const start = startFor(n);
            n.position({ x: start.x + rawDelta.x + snap.dx * sr, y: start.y + rawDelta.y + snap.dy * sr });
          });
          getTransformers().forEach((tr) => tr.forceUpdate());
          updatePerspectiveSelections();
          showSmartGuides(snap);
        }
      });
      node.on("dragend", function () {
        hideSmartGuides();
        try {
          // Dragging moves the whole group; node.x()/y() is its local top-left
          // (already rotated with the group) — commit directly. Using the AABB
          // would shift the box for non-cardinal rotations.
          if (page && _multiDragStarts) {
            const activeSelIds = page._selectedLayerIds || [lay.id];
            const selectedNodes = activeSelIds
              .map((id) => layerTextNodes.find((n) => n.getAttr("layerId") === id))
              .filter((n): n is Konva.Group => !!n);
            selectedNodes.forEach((n) => {
              const img = stageToImg(n.x(), n.y());
              const target = page.layers.find(function (l) {
                return l.id === (n.getAttr("layerId") as string);
              });
              if (target) {
                const dx = img.x - target.bbox.x;
                const dy = img.y - target.bbox.y;
                if (target.type === "shape" && target.pathNodes && (dx || dy)) {
                  target.pathNodes.forEach((pt) => {
                    pt.x += dx;
                    pt.y += dy;
                    if (pt.inX !== undefined) pt.inX += dx;
                    if (pt.inY !== undefined) pt.inY += dy;
                    if (pt.outX !== undefined) pt.outX += dx;
                    if (pt.outY !== undefined) pt.outY += dy;
                  });
                }
                target.bbox.x = img.x;
                target.bbox.y = img.y;
              }
            });
            getTransformers().forEach((tr) => tr.forceUpdate());
            history.snapshot();
          } else if (page) {
            const img = stageToImg(node.x(), node.y());
            const target = page.layers.find(function (l) {
              return l.id === (node.getAttr("layerId") as string);
            });
            if (target) {
              const dx = img.x - target.bbox.x;
              const dy = img.y - target.bbox.y;
              if (target.type === "shape" && target.pathNodes && (dx || dy)) {
                target.pathNodes.forEach((pt) => {
                  pt.x += dx;
                  pt.y += dy;
                  if (pt.inX !== undefined) pt.inX += dx;
                  if (pt.inY !== undefined) pt.inY += dy;
                  if (pt.outX !== undefined) pt.outX += dx;
                  if (pt.outY !== undefined) pt.outY += dy;
                });
              }
              target.bbox.x = img.x;
              target.bbox.y = img.y;
              history.snapshot();
            }
          }
          sidebar.render();
          syncFormatBarFromSelection();
        } finally {
          _multiDragStarts = null;
          _dragPointerStart = null;
          _singleDragStart = null;
        }
      });
      node.on("transformend", function () {
        // Multi-node transform is handled on the Transformer instance;
        // single-node transform falls back here if not handled by transformer.
        const tr = getTransformer();
        const trNodes = tr?.nodes() || [];
        if (trNodes.length <= 1) {
          onNodeTransformEnd(node);
        }
        // Box was resized with the transformer while editing — onNodeTransformEnd()
        // full-renders, so re-hide the fresh node's glyphs, keep the handles
        // attached and move the textarea to the new box.
        if (getEditingLayerId() === lay.id) {
          refreshEditingState();
          const ta = getEditor();
          if (ta) {
            ta.focus();
            restoreEditorSelection();
          }
        }
      });
      addPerspectiveImage(lay, node);
      konvaLayer.add(node);
      layerTextNodes.push(node);
    });

  syncTransformerSelection();
  konvaLayer.draw();
  // Full render (zoom/pan) while editing must not show the committed text
  // as a "shadow" under the textarea — re-hide glyphs + re-sync the editor.
  refreshEditingState();
  syncFormatBarFromSelection();
}
