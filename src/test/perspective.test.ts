import { beforeEach, describe, expect, it, vi } from "vitest";
import Konva from "konva";
import type { Page, PageLayer } from "../renderer/types";

const overlayMocks = vi.hoisted(() => ({
  page: null as Page | null,
  host: null as Konva.Group | null,
  nodes: [] as Konva.Group[],
  scale: 1,
  snapshot: vi.fn(),
  render: vi.fn(),
  editing: null as string | null,
}));
vi.mock("../renderer/lib/state", () => ({ state: { getActivePage: () => overlayMocks.page, activeTool: "select", get editingPerspectiveLayerId() { return overlayMocks.editing; } } }));
vi.mock("../renderer/lib/canvas/index", () => ({ canvas: { getLayer: () => overlayMocks.host, getScaleRatio: () => overlayMocks.scale, render: overlayMocks.render } }));
vi.mock("../renderer/lib/sidebar", () => ({ sidebar: { render: vi.fn() } }));
vi.mock("../renderer/lib/history", () => ({ history: { snapshot: overlayMocks.snapshot } }));
vi.mock("../renderer/lib/canvas/tools/text/shared", () => ({ layerTextNodes: overlayMocks.nodes, stageToImg: (x: number, y: number) => ({ x, y }), getEditingLayerId: () => null }));
vi.mock("../renderer/lib/canvas/tools/pen/direct-select", () => ({ isEditingShapePath: () => false }));
vi.mock("../renderer/lib/canvas/tools/text/editor", () => ({ previewEditorTransform: vi.fn() }));
vi.mock("../renderer/lib/canvas/tools/text/node-factory", () => ({ makeNode: vi.fn() }));
vi.mock("../renderer/lib/canvas/tools/text/font-fit", () => ({ getTextWrapWidth: () => 0, usesBubbleWrap: () => false }));
import { resetTransformer, syncTransformerSelection, updatePerspectiveSelections } from "../renderer/lib/canvas/tools/text/transformer";
import { inverseHomography, isConvexPerspective, limitedPerspectiveScale, perspectiveOutputBounds } from "../renderer/lib/canvas/tools/text/perspective-math";
import { PerspectiveSession, type Quad } from "../renderer/lib/canvas/tools/text/perspective-session";

describe("perspective selection integration", () => {
  let layer: PageLayer;
  let node: Konva.Group;
  let pointer: { x: number; y: number };
  const quad: NonNullable<PageLayer["perspective"]> = [[0.1, 0.2], [0.9, 0.1], [1.1, 0.8], [-0.1, 1]];
  beforeEach(() => {
    resetTransformer();
    overlayMocks.nodes.length = 0;
    overlayMocks.scale = 2;
    overlayMocks.editing = null;
    overlayMocks.snapshot.mockClear();
    overlayMocks.render.mockClear();
    layer = { id: "p", type: "text-free", bbox: { x: 0, y: 0, w: 100, h: 50, rotation: 0 }, perspective: structuredClone(quad) } as PageLayer;
    overlayMocks.page = { layers: [layer], _selectedLayerId: "p", _selectedLayerIds: ["p"] } as Page;
    overlayMocks.host = new Konva.Group({ x: 7, y: 11, scaleX: 1.5, scaleY: 1.5 });
    node = new Konva.Group({ layerId: "p", x: 30, y: 40, rotation: 90 });
    overlayMocks.host.add(node);
    overlayMocks.nodes.push(node);
    pointer = { x: 0, y: 0 };
    vi.spyOn(node, "getStage").mockImplementation(() => ({ getPointerPosition: () => pointer, batchDraw: () => {} }) as unknown as Konva.Stage);
    syncTransformerSelection();
  });
  function overlay() { return overlayMocks.host!.findOne<Konva.Group>(".perspective-selection")!; }
  function drag(handle: Konva.Circle, dx: number, dy: number) {
    const start = node.getAbsoluteTransform().point({ x: handle.name().endsWith("corner") ? 20 : 100, y: handle.name().endsWith("corner") ? 20 : 15 });
    pointer = start;
    handle.fire("dragstart", { evt: {} });
    pointer = node.getAbsoluteTransform().point({ x: (handle.name().endsWith("corner") ? 20 : 100) + dx, y: (handle.name().endsWith("corner") ? 20 : 15) + dy });
    handle.fire("dragmove", { evt: {} });
    handle.fire("dragend", { evt: {} });
  }
  it("positions handles from quad through layer and parent transforms, and follows movement", () => {
    const handles = overlay().find<Konva.Circle>(".perspective-selection-corner");
    expect(handles).toHaveLength(4);
    expect(handles[0].x()).toBeCloseTo(10);
    expect(handles[0].y()).toBeCloseTo(60);
    node.position({ x: 50, y: 70 });
    node.fire("dragmove");
    expect(handles[0].x()).toBeCloseTo(30);
    expect(handles[0].y()).toBeCloseTo(90);
    node.scale({ x: 2, y: 0.5 });
    updatePerspectiveSelections();
    expect(handles[0].x()).toBeCloseTo(40);
    expect(handles[0].y()).toBeCloseTo(110);
  });
  it("commits corner and edge gestures once and restores via history-style reload", () => {
    const original = structuredClone(layer.perspective);
    drag(overlay().find<Konva.Circle>(".perspective-selection-corner")[0], 20, 10);
    expect(layer.perspective![0][0]).toBeCloseTo(0.2);
    expect(layer.perspective![0][1]).toBeCloseTo(0.3);
    expect(overlayMocks.snapshot).toHaveBeenCalledTimes(1);
    syncTransformerSelection();
    drag(overlay().find<Konva.Circle>(".perspective-selection-edge")[0], 10, 10);
    expect(layer.perspective![0][0]).toBeCloseTo(0.25);
    expect(layer.perspective![1][0]).toBeCloseTo(0.95);
    expect(overlayMocks.snapshot).toHaveBeenCalledTimes(2);
    layer.perspective = original;
    syncTransformerSelection();
    expect(overlay().find<Konva.Circle>(".perspective-selection-corner")[0].x()).toBeCloseTo(10);
  });
  it("does not snapshot a no-op or commit after locking during a gesture", () => {
    const handle = overlay().find<Konva.Circle>(".perspective-selection-corner")[0];
    drag(handle, 0, 0);
    expect(overlayMocks.snapshot).not.toHaveBeenCalled();
    const original = structuredClone(layer.perspective);
    pointer = node.getAbsoluteTransform().point({ x: 20, y: 20 });
    handle.fire("dragstart", { evt: {} });
    pointer = node.getAbsoluteTransform().point({ x: 30, y: 30 });
    handle.fire("dragmove", { evt: {} });
    layer.locked = true;
    handle.fire("dragend", { evt: {} });
    expect(layer.perspective).toEqual(original);
    expect(overlayMocks.snapshot).not.toHaveBeenCalled();
  });
  it("removes overlays on deselection, editing and lock", () => {
    layer.locked = true;
    syncTransformerSelection();
    expect(overlay()).toBeUndefined();
    expect(node.draggable()).toBe(false);
    layer.locked = false;
    overlayMocks.editing = "p";
    syncTransformerSelection();
    expect(overlay()).toBeUndefined();
    overlayMocks.editing = null;
    overlayMocks.page!._selectedLayerId = null;
    overlayMocks.page!._selectedLayerIds = [];
    syncTransformerSelection();
    expect(overlay()).toBeUndefined();
  });
});

describe("perspective geometry", () => {
  it("edits saved skewed quad corners and edges while rejecting invalid geometry", () => {
    const quad: Quad = [{ x: -20, y: 10 }, { x: 90, y: 0 }, { x: 110, y: 80 }, { x: 0, y: 100 }];
    const session = new PerspectiveSession("layer", quad);
    session.beginMove({ kind: "corner", index: 0 });
    expect(session.move(10, 5)).toBe(true);
    expect(session.quad?.[0]).toEqual({ x: -10, y: 15 });
    expect(session.move(200, 200)).toBe(false);
    session.endMove();
    session.beginMove({ kind: "edge", index: 1 });
    expect(session.move(5, 0)).toBe(true);
    expect(session.quad?.[1]).toEqual({ x: 95, y: 0 });
    expect(session.quad?.[2]).toEqual({ x: 115, y: 80 });
    session.endMove();
  });
  it("limits raster scale without changing aspect ratio or enlarging small inputs", () => {
    expect(limitedPerspectiveScale(200, 100, 2, 8192)).toBe(2);
    expect(limitedPerspectiveScale(10000, 5000, 4, 8192)).toBeCloseTo(4096 / 10000);
    expect(limitedPerspectiveScale(5000, 10000, 4, 1024)).toBeCloseTo(1024 / 10000);
    expect(limitedPerspectiveScale(0, 100, 1, 4096)).toBe(0);
    expect(limitedPerspectiveScale(100, 100, Infinity, 4096)).toBe(0);
    const scale = limitedPerspectiveScale(100000, 99999, 10, 4096);
    expect(Math.ceil(100000 * scale) * Math.ceil(99999 * scale)).toBeLessThanOrEqual(16_777_216);
  });
  it("accepts convex quads and rejects crossed or collinear points", () => {
    expect(isConvexPerspective([[0, 0], [1, 0], [1, 1], [0, 1]])).toBe(true);
    expect(isConvexPerspective([[0, 0], [1, 1], [1, 0], [0, 1]])).toBe(false);
    expect(isConvexPerspective([[0, 0], [0.5, 0], [1, 0], [0, 1]])).toBe(false);
  });

  it("maps TL, TR, BR, BL in normalized coordinates through inverse homography", () => {
    const quad = [{ x: 0.1, y: 0.2 }, { x: 0.9, y: 0.1 }, { x: 0.8, y: 0.9 }, { x: 0.2, y: 0.8 }];
    const inverse = inverseHomography(quad);
    const uv = [[0, 0], [1, 0], [1, 1], [0, 1]];
    const inverseMap = (x: number, y: number) => {
      const w = inverse[6] * x + inverse[7] * y + inverse[8];
      return [(inverse[0] * x + inverse[1] * y + inverse[2]) / w, (inverse[3] * x + inverse[4] * y + inverse[5]) / w];
    };
    quad.forEach(({ x, y }, i) => {
      const actual = inverseMap(x, y);
      expect(actual[0]).toBeCloseTo(uv[i][0]);
      expect(actual[1]).toBeCloseTo(uv[i][1]);
    });
  });

  it("computes dynamic export bounds including corners beyond the original box", () => {
    expect(perspectiveOutputBounds([{ x: -0.2, y: 0.1 }, { x: 1.3, y: -0.1 }, { x: 1, y: 1.2 }, { x: 0, y: 1 }])).toEqual({
      x: -0.2, y: -0.1, width: 1.5, height: 1.3,
    });
  });
});

