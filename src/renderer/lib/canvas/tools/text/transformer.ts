/** Text Tool — Transformer (move / resize / scale font) */
import Konva from "konva";
import { state } from "../../../state";
import { canvas } from "../../index";
import { sidebar } from "../../../sidebar";
import { history } from "../../../history";
import { layerTextNodes, stageToImg, getEditingLayerId } from "./shared";
import { isEditingShapePath } from "../pen/direct-select";
import { scaleTextSize, shouldPreserveTextLayout } from "./transform-intent";
import { previewEditorTransform } from "./editor";
import { getTextWrapWidth, usesBubbleWrap } from "./font-fit";
import { makeNode } from "./node-factory";
import { PerspectiveSession, type Handle, type Quad } from "./perspective-session";
import type { PageLayer } from "../../../../types";

let _perspectiveOverlays: Konva.Group[] = [];
let _textTransformers: Konva.Transformer[] = [];
const transformAnchors = new WeakMap<Konva.Group, string>();
const sideAnchors = new Set(["middle-left", "middle-right", "top-center", "bottom-center"]);

export function previewCanvasSideResize(node: Konva.Group, anchor: string): void {
  if (!sideAnchors.has(anchor)) return;
  const page = state.getActivePage();
  const id = node.getAttr("layerId") as string;
  const layer = page?.layers.find((item) => item.id === id);
  if (!layer || (layer.type !== "text-dialogue" && layer.type !== "text-free")) return;
  const text = layer.translation || layer.source || "";
  if (!text || layer.perspective) return;
  const sx = node.scaleX(), sy = node.scaleY();
  if (sx <= 0 || sy <= 0) return;
  const previewLayer = {
    ...layer,
    bbox: {
      ...layer.bbox,
      w: Math.max(8, Math.round(layer.bbox.w * sx)),
      h: Math.max(8, Math.round(layer.bbox.h * sy)),
    },
    typography: { ...layer.typography },
    wrapWidth: undefined,
    layoutLines: undefined,
  };
  const preview = makeNode(previewLayer, text);
  node.find(".layer-text-preview").forEach((child) => child.destroy());
  node.find(".layer-text-glyphs, .layer-text-glow").forEach((child) => child.visible(false));
  preview.getChildren()[0]?.destroy();
  preview.setAttrs({ name: "layer-text-preview", x: 0, y: 0, rotation: 0, scaleX: 1 / sx, scaleY: 1 / sy, listening: false });
  node.add(preview);
  node.getLayer()?.batchDraw();
}


export function getTransformer(): Konva.Transformer | null {
  return _textTransformers[0] || null;
}

export function getTransformers(): Konva.Transformer[] {
  return _textTransformers;
}

export function updatePerspectiveSelections(): void {
  _perspectiveOverlays.forEach((overlay) => overlay.fire("perspective-update"));
}

export function resetTransformer(): void {
  _textTransformers.forEach((tr) => tr.destroy());
  _textTransformers = [];
  _perspectiveOverlays.forEach((overlay) => overlay.destroy());
  _perspectiveOverlays = [];
  layerTextNodes.forEach((node) => node.off(".perspectiveSelection"));
}

/** Quad coordinates are local to the layer; node transform handles rotation and zoom. */
export function createPerspectiveSelection(node: Konva.Group, layer: PageLayer): Konva.Group {
  const sr = canvas.getScaleRatio();
  const quad = layer.perspective!.map(([x, y]) => ({ x: x * layer.bbox.w * sr, y: y * layer.bbox.h * sr })) as Quad;
  const session = new PerspectiveSession(layer.id, quad);
  const overlay = new Konva.Group({ name: "perspective-selection" });
  const outline = new Konva.Line({ closed: true, stroke: "#e94560", strokeWidth: 1, listening: false });
  overlay.add(outline);
  const handles: Konva.Circle[] = [];
  const update = () => {
    const points = session.quad!;
    const parent = overlay.getParent();
    const transform = parent
      ? parent.getAbsoluteTransform().copy().invert().multiply(node.getAbsoluteTransform())
      : node.getAbsoluteTransform().copy();
    const mapped = points.map((p) => transform.point(p));
    outline.points(mapped.flatMap((p) => [p.x, p.y]));
    mapped.forEach((p, i) => {
      handles[i * 2].position(p);
      const next = mapped[(i + 1) % 4];
      handles[i * 2 + 1].position({ x: (p.x + next.x) / 2, y: (p.y + next.y) / 2 });
    });
    overlay.getLayer()?.batchDraw();
  };
  const bind = (handle: Handle) => {
    const circle = new Konva.Circle({ radius: 4, fill: "white", stroke: "#e94560", strokeWidth: 1.5, hitStrokeWidth: 14, draggable: true, name: `perspective-selection-${handle.kind}` });
    let start: { x: number; y: number } | null = null;
    circle.on("dragstart", (event) => {
      event.cancelBubble = true;
      const pointer = node.getStage()?.getPointerPosition();
      if (layer.locked || !pointer) { start = null; circle.stopDrag(); return; }
      start = node.getAbsoluteTransform().copy().invert().point(pointer);
      session.beginMove(handle);
    });
    circle.on("dragmove", (event) => {
      event.cancelBubble = true;
      const pointer = node.getStage()?.getPointerPosition();
      if (!pointer || !start || layer.locked) return;
      const point = node.getAbsoluteTransform().copy().invert().point(pointer);
      const e = event.evt as MouseEvent;
      session.move(point.x - start.x, point.y - start.y, e.shiftKey, e.altKey);
      update();
    });
    circle.on("dragend", (event) => {
      event.cancelBubble = true;
      if (!start) return;
      start = null;
      session.endMove();
      const next = session.quad!;
      if (layer.locked) { session.undo(); update(); return; }
      const changed = next.some((p, i) => Math.abs(p.x - quad[i].x) > 1e-7 || Math.abs(p.y - quad[i].y) > 1e-7);
      const perspective = next.map((p) => [p.x / (layer.bbox.w * sr), p.y / (layer.bbox.h * sr)]) as NonNullable<PageLayer["perspective"]>;
      if (changed) {
        layer.perspective = perspective;
        canvas.render();
        sidebar.render();
        history.snapshot();
      } else update();
    });
    handles.push(circle);
    overlay.add(circle);
  };
  for (let i = 0; i < 4; i++) { bind({ kind: "corner", index: i }); bind({ kind: "edge", index: i }); }
  node.on("dragmove.perspectiveSelection transform.perspectiveSelection", update);
  overlay.on("perspective-update", update);
  return overlay;
}

export function createTextTransformer(node: Konva.Group): Konva.Transformer {
  const nodeId = node.getAttr("layerId") as string;
  // Corner anchors keep the text layout proportional; side anchors reshape one axis.
  const keepRatio = true;
  const tr = new Konva.Transformer({
    nodes: [node],
    rotateEnabled: false,
    keepRatio,
    flipEnabled: false,
    shiftBehavior: "none",
    enabledAnchors: [
      "top-left",
      "top-center",
      "top-right",
      "middle-left",
      "middle-right",
      "bottom-left",
      "bottom-center",
      "bottom-right",
    ],
    anchorStroke: "#e94560",
    anchorFill: "#ffffff",
    anchorSize: 7,
    anchorStrokeWidth: 1.5,
    borderStroke: "#e94560",
    borderStrokeWidth: 1,
    padding: 0,
    ignoreStroke: true,
  });
  let previewFrame: number | undefined;
  tr.on("transformstart", function () {
    transformAnchors.set(node, tr.getActiveAnchor() || "");
  });
  tr.on("transform", function () {
    const anchor = transformAnchors.get(node) || "";
    if (getEditingLayerId() === nodeId) {
      previewEditorTransform(node, anchor);
    } else if (sideAnchors.has(anchor) && previewFrame === undefined) {
      previewFrame = requestAnimationFrame(() => {
        previewFrame = undefined;
        previewCanvasSideResize(node, anchor);
      });
    }
  });
  tr.on("transformend", function () {
    if (previewFrame !== undefined) {
      cancelAnimationFrame(previewFrame);
      previewFrame = undefined;
    }
    node.find(".layer-text-preview").forEach((child) => child.destroy());
    node.find(".layer-text-glyphs, .layer-text-glow").forEach((child) => child.visible(true));
    node.getLayer()?.batchDraw();
    commitNodesTransform([node], transformAnchors.get(node));
    transformAnchors.delete(node);
  });
  return tr;
}

/** Attach individual transformers to each selected layer's node */
export function syncTransformerSelection(): void {
  const page = state.getActivePage();
  const konvaLayer = canvas.getLayer();
  resetTransformer();
  if (!konvaLayer || !page) return;

  const selIds =
    page._selectedLayerIds && page._selectedLayerIds.length > 0
      ? page._selectedLayerIds
      : page._selectedLayerId
        ? [page._selectedLayerId]
        : [];
  const nodes = selIds
    .map(function (selId) {
      return layerTextNodes.find(function (n) {
        return n.getAttr("layerId") === selId;
      });
    })
    .filter(function (n): n is Konva.Group {
      return !!n;
    });

  const canDrag =
    state.activeTool === "select" || state.activeTool === "text";
  const perspectiveEditingId = state.editingPerspectiveLayerId;

  layerTextNodes.forEach((n) => {
    const lid = n.getAttr("layerId") as string;
    const lay = page.layers.find((l) => l.id === lid);
    const locked = !!lay?.locked;
    n.listening(!locked);
    n.draggable(canDrag && !locked && lid !== perspectiveEditingId && !isEditingShapePath(lid));
  });

  if (perspectiveEditingId) return;

  if (nodes.length > 0) {
    const trNodes = nodes.filter((n) => {
      const lid = n.getAttr("layerId") as string;
      const lay = page.layers.find((l) => l.id === lid);
      return !lay?.locked && !isEditingShapePath(lid);
    });
    if (!canDrag && state.activeTool !== "lasso" && state.activeTool !== "rect") {
      nodes.forEach((n) => n.draggable(false));
    } else {
      trNodes.forEach((node) => {
        if (canDrag) node.draggable(true);
        node.listening(true);
        const lay = page.layers.find((item) => item.id === node.getAttr("layerId"));
        if (lay?.perspective) {
          const overlay = createPerspectiveSelection(node, lay);
          konvaLayer.add(overlay);
          _perspectiveOverlays.push(overlay);
          overlay.fire("perspective-update");
        } else {
          const tr = createTextTransformer(node);
          konvaLayer.add(tr);
          _textTransformers.push(tr);
        }
      });
    }
  }
}

/** Wrap an angle to (-180, 180] */
function normalizeRotation(deg: number): number {
  let r = ((deg % 360) + 360) % 360;
  if (r > 180) r -= 360;
  return Math.round(r);
}

/** Commit transforms of one or more nodes back to the layer model */
export function commitNodesTransform(
  nodes: Konva.Group[],
  anchor?: string,
): void {
  const page = state.getActivePage();
  if (!page || !nodes.length) return;
  const sr = canvas.getScaleRatio();
  const changedNodes = nodes.filter((node) => {
    const id = node.getAttr("layerId") as string;
    const lay = page.layers.find((l) => l.id === id);
    if (!lay) return false;
    const sx = node.scaleX();
    const sy = node.scaleY();
    const rot = normalizeRotation(node.rotation() || 0);
    const p = stageToImg(node.x(), node.y());
    return !(Math.abs(sx - 1) < 0.001 && Math.abs(sy - 1) < 0.001 &&
      rot === normalizeRotation(lay.bbox.rotation || 0) &&
      p.x === lay.bbox.x && p.y === lay.bbox.y);
  });
  if (!changedNodes.length) return;

  for (const node of changedNodes) {
    const id = node.getAttr("layerId") as string;
    const lay = page.layers.find(function (l) {
      return l.id === id;
    });
    if (!lay) continue;

    const sx = node.scaleX();
    const sy = node.scaleY();
    const rot = normalizeRotation(node.rotation() || 0);
    const pureRotate = Math.abs(sx - 1) < 0.001 && Math.abs(sy - 1) < 0.001;
    const editingId = getEditingLayerId();
    const editing = editingId !== null && editingId === id;
    const horizontalAnchor =
      anchor === "middle-left" ||
      anchor === "middle-right" ||
      (anchor === undefined && Math.abs(sy - 1) < 0.001 && Math.abs(sx - 1) >= 0.001);
    const verticalAnchor =
      anchor === "top-center" ||
      anchor === "bottom-center" ||
      (anchor === undefined && Math.abs(sx - 1) < 0.001 && Math.abs(sy - 1) >= 0.001);
    const sideAnchor = horizontalAnchor || verticalAnchor;
    // Side anchors resize a single axis; corners use Konva's dominant drag axis.
    const k = pureRotate
      ? 1
      : sideAnchor
        ? horizontalAnchor
          ? Math.abs(sx)
          : Math.abs(sy)
        : Math.abs(sx) >= Math.abs(sy)
          ? Math.abs(sx)
          : Math.abs(sy);
    const rect = node.findOne<Konva.Rect>(".layer-text-box");
    const resizeTarget =
      rect ?? node.findOne<Konva.Image>(".layer-image-content");

    const oldX = lay.bbox.x;
    const oldY = lay.bbox.y;
    const oldW = Math.max(1, lay.bbox.w);
    const oldH = Math.max(1, lay.bbox.h);

    const p = stageToImg(node.x(), node.y());
    lay.bbox.x = p.x;
    lay.bbox.y = p.y;
    if (resizeTarget && lay.type !== "image") {
      const isTextLayer = lay.type === "text-free" || lay.type === "text-dialogue";
      const preserveLayout = shouldPreserveTextLayout(
        pureRotate,
        isTextLayer,
        sideAnchor,
      );
      if (!pureRotate) {
        if (editing && !sideAnchor) {
          const text = lay.translation || lay.source || "";
          const width = lay.wrapWidth ?? getTextWrapWidth(oldW, oldH, text, usesBubbleWrap(lay));
          lay.wrapWidth = width * k;
        } else {
          delete lay.wrapWidth;
        }
      }
      if (preserveLayout && !editing) {
        const glyphs = node.findOne<Konva.Text>('.layer-text-glyphs');
        const rendered = glyphs?.text();
        if (rendered !== undefined) lay.layoutLines = rendered.split("\n");
      }
      if (sideAnchor) {
        // Side handles reshape the box without scaling the type.
        lay.bbox.w = Math.max(8, Math.round((resizeTarget.width() * sx) / sr));
        lay.bbox.h = Math.max(8, Math.round((resizeTarget.height() * sy) / sr));
      } else {
        // Corner handles scale original bounds uniformly, independent of bbox distortion.
        lay.bbox.w = Math.max(8, Math.round(oldW * k));
        lay.bbox.h = Math.max(8, Math.round(oldH * k));
      }
    } else if (resizeTarget) {
      // Images keep Konva's per-axis scale (side handles change one side).
      lay.bbox.w = Math.max(8, Math.round((resizeTarget.width() * sx) / sr));
      lay.bbox.h = Math.max(8, Math.round((resizeTarget.height() * sy) / sr));
    }
    const isTextLayer =
      lay.type === "text-free" || lay.type === "text-dialogue";
    if (isTextLayer && sideAnchor && !pureRotate) {
      delete lay.layoutLines;
    }
    lay.bbox.rotation = rot;
    lay.typography.rotation = rot;

    if (lay.type === "shape" && lay.pathNodes) {
      const rx = pureRotate ? 1 : lay.bbox.w / oldW;
      const ry = pureRotate ? 1 : lay.bbox.h / oldH;
      const mapX = (v: number) => Math.round(lay.bbox.x + (v - oldX) * rx);
      const mapY = (v: number) => Math.round(lay.bbox.y + (v - oldY) * ry);
      lay.pathNodes.forEach((pt) => {
        pt.x = mapX(pt.x);
        pt.y = mapY(pt.y);
        if (pt.inX !== undefined) pt.inX = mapX(pt.inX);
        if (pt.inY !== undefined) pt.inY = mapY(pt.inY);
        if (pt.outX !== undefined) pt.outX = mapX(pt.outX);
        if (pt.outY !== undefined) pt.outY = mapY(pt.outY);
      });
    }

    // Corner handles scale type along with the box.
    if (!pureRotate && !sideAnchor && isTextLayer && k !== 1) {
      if (lay.typography.fontSize !== null) {
        // 1-decimal keeps small drags from rounding the layout away.
        lay.typography.fontSize = scaleTextSize(lay.typography.fontSize, k);
      }
      if (lay.typography.strokeWidth > 0) {
        lay.typography.strokeWidth = Math.max(
          0,
          Math.round(lay.typography.strokeWidth * k * 10) / 10,
        );
      }
      if (lay.spans?.length) {
        lay.spans = lay.spans.map((s) =>
          s.fontSize != null
            ? {
                ...s,
                fontSize: scaleTextSize(s.fontSize, k),
              }
            : s,
        );
      }
    }
    node.scaleX(1);
    node.scaleY(1);
  }

  canvas.render();
  sidebar.render();
  history.snapshot();
}

/** Commit a transform back to the layer model */
export function onNodeTransformEnd(node: Konva.Group): void {
  commitNodesTransform([node], transformAnchors.get(node));
}
