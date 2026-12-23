import { describe, expect, it, vi } from "vitest";
import {
  accumulateAltIntent,
  scaleTextSize,
  shouldPreserveTextLayout,
} from "../renderer/lib/canvas/tools/text/transform-intent";
import type Konva from "konva";
import type { Page, PageLayer } from "../renderer/types";

const mocks = vi.hoisted(() => ({
  FakeTransformer: class {
    callbacks = new Map<string, (event?: { evt?: { altKey?: boolean } }) => void>();
    constructor(config: unknown) { void config; mocks.transformerInstances.push(this); }
    on(name: string, callback: (event?: { evt?: { altKey?: boolean } }) => void) { this.callbacks.set(name, callback); return this; }
    getActiveAnchor() { return mocks.activeAnchor; }
    destroy() {}
  },

  page: null as Page | null,
  scaleRatio: 1,
  snapshot: vi.fn(),
  canvasRender: vi.fn(),
  editingLayerId: null as string | null,
  layerTextNodes: [] as unknown[],
  transformerInstances: [] as Array<{ callbacks: Map<string, (event?: { evt?: { altKey?: boolean } }) => void> }>,
  sidebarRender: vi.fn(),
  activeTool: "text",
  activeAnchor: "middle-right",
  previewEditorTransform: vi.fn(),
}));

vi.mock("../renderer/lib/state", () => ({
  state: { getActivePage: () => mocks.page, editingPerspectiveLayerId: null },
}));
vi.mock("../renderer/lib/canvas/index", () => ({
  canvas: { getScaleRatio: () => mocks.scaleRatio, render: mocks.canvasRender },
}));
vi.mock("../renderer/lib/sidebar", () => ({ sidebar: { render: mocks.sidebarRender } }));
vi.mock("../renderer/lib/history", () => ({ history: { snapshot: mocks.snapshot } }));
vi.mock("../renderer/lib/canvas/tools/text/shared", () => ({
  layerTextNodes: [], stageToImg: (x: number, y: number) => ({ x, y }),
  getEditingLayerId: () => mocks.editingLayerId,
}));
vi.mock("../renderer/lib/canvas/tools/pen/direct-select", () => ({
  isEditingShapePath: () => false,
}));
vi.mock("../renderer/lib/canvas/tools/text/font-fit", () => ({
  getTextWrapWidth: (width: number) => width * 0.98,
  usesBubbleWrap: () => false,
}));
vi.mock("../renderer/lib/canvas/tools/text/editor", () => ({
  previewEditorTransform: mocks.previewEditorTransform,
}));
vi.mock("konva", () => ({ default: { Transformer: mocks.FakeTransformer } }));

import { commitNodesTransform, createTextTransformer } from "../renderer/lib/canvas/tools/text/transformer";

describe("transform commit integration", () => {
  function setupLayer(): PageLayer {
    const layer = {
      id: "text-1",
      type: "text-free",
      bbox: { x: 0, y: 0, w: 100, h: 40, rotation: 0 },
      typography: { fontSize: 20, strokeWidth: 0, rotation: 0 },
      layoutLines: ["saved line", "second line"],
    } as unknown as PageLayer;
    mocks.page = { layers: [layer], inpaintMasks: [] } as unknown as Page;
    mocks.scaleRatio = 1;
    mocks.snapshot.mockClear();
    mocks.canvasRender.mockClear();
    mocks.sidebarRender.mockClear();
    return layer;
  }

  function makeNode(sx: number, sy: number, x = 10, y = 20) {
    const rect = { width: () => 100, height: () => 40 };
    const glyphs = { text: () => "rendered first\nrendered second" };
    return {
      getAttr: (name: string) => name === "layerId" ? "text-1" : undefined, scaleX: vi.fn(() => sx), scaleY: vi.fn(() => sy),
      rotation: () => 0, x: () => x, y: () => y,
      findOne: (selector: string) => selector === ".layer-text-box" ? rect
        : selector === ".layer-text-glyphs" ? glyphs : undefined,
    } as unknown as Konva.Group;
  }

  it("persists rendered lines and scales base and span typography after corner commit", () => {
    const layer = setupLayer();
    layer.spans = [
      { start: 0, end: 4, fontSize: 12 },
      { start: 5, end: 8, fontSize: null },
    ];
    commitNodesTransform([makeNode(1.5, 1.5)], "top-left");
    expect(layer.layoutLines).toEqual(["rendered first", "rendered second"]);
    expect(layer.typography.fontSize).toBe(30);
    expect(layer.spans?.[0].fontSize).toBe(18);
    expect(layer.spans?.[1].fontSize).toBeNull();
    expect(mocks.snapshot).toHaveBeenCalledOnce();
  });

  it.each(["top-left", "top-right", "bottom-left", "bottom-right"]) (
    "commits transformed bounds and exact layout for %s corner anchor",
    (anchor) => {
      const layer = setupLayer();
        layer.spans = [{ start: 0, end: 4, fontSize: 12 }];
      const rect = { width: () => 120, height: () => 50 };
      const base = makeNode(1.5, 0.75);
      const node = {
        ...base,
        findOne: (selector: string) => selector === ".layer-text-box" ? rect
          : selector === ".layer-text-glyphs" ? { text: () => "rendered first\nrendered second" } : undefined,
      } as unknown as Konva.Group;
      commitNodesTransform([node], anchor);
      expect(layer.bbox.w).toBe(150);
      expect(layer.bbox.h).toBe(60);
      expect(layer.layoutLines).toEqual(["rendered first", "rendered second"]);
      expect(layer.typography.fontSize).toBe(30);
      expect(layer.spans?.[0].fontSize).toBe(18);
      expect(mocks.snapshot).toHaveBeenCalledOnce();
    },
  );

  it("preserves layout on corner commit while edit mode is active", () => {
    const layer = setupLayer();
    mocks.editingLayerId = "text-1";
    commitNodesTransform([makeNode(1.5, 1.5)], "top-left");
    expect(layer.layoutLines).toEqual(["saved line", "second line"]);
    expect(layer.typography.fontSize).toBe(30);
    expect(layer.bbox.w).toBe(150);
    expect(layer.wrapWidth).toBeCloseTo(147);
    mocks.editingLayerId = null;
  });

  it("previews corner transforms while editing", () => {
    setupLayer();
    mocks.editingLayerId = "text-1";
    mocks.activeAnchor = "top-left";
    mocks.previewEditorTransform.mockClear();
    const node = makeNode(1.5, 1.5);
    const transformer = createTextTransformer(node);
    const callbacks = (transformer as unknown as { callbacks: Map<string, (event?: { evt?: { altKey?: boolean } }) => void> }).callbacks;
    callbacks.get("transformstart")?.();
    callbacks.get("transform")?.({ evt: { altKey: false } });
    expect(mocks.previewEditorTransform).toHaveBeenCalledWith(node, "top-left");
    mocks.activeAnchor = "middle-right";
    mocks.editingLayerId = null;
  });

  it("preserves layout on Alt side commit while edit mode is active", () => {
    const layer = setupLayer();
    mocks.editingLayerId = "text-1";
    commitNodesTransform([makeNode(1.5, 1)], "middle-right", true);
    expect(layer.layoutLines).toEqual(["saved line", "second line"]);
    mocks.editingLayerId = null;
  });

  it("resizes only horizontal bbox dimension and clears layout without Alt", () => {
    const layer = setupLayer();
    commitNodesTransform([makeNode(1.5, 1)], "middle-right", false);
    expect(layer.bbox.w).toBe(150);
    expect(layer.bbox.h).toBe(40);
    expect(layer.layoutLines).toBeUndefined();
    expect(layer.typography.fontSize).toBe(20);
  });

  it("resizes only horizontal bbox dimension and preserves layout with Alt", () => {
    const layer = setupLayer();
    commitNodesTransform([makeNode(1.5, 1)], "middle-right", true);
    expect(layer.bbox.w).toBe(150);
    expect(layer.bbox.h).toBe(40);
    expect(layer.layoutLines).toEqual(["rendered first", "rendered second"]);
  });

  it("resizes only vertical bbox dimension and clears layout without Alt", () => {
    const layer = setupLayer();
    commitNodesTransform([makeNode(1, 1.5)], "top-center", false);
    expect(layer.bbox.w).toBe(100);
    expect(layer.bbox.h).toBe(60);
    expect(layer.layoutLines).toBeUndefined();
    expect(layer.typography.fontSize).toBe(20);
  });

  it("resizes only vertical bbox dimension and preserves layout with Alt", () => {
    const layer = setupLayer();
    commitNodesTransform([makeNode(1, 1.5)], "top-center", true);
    expect(layer.bbox.w).toBe(100);
    expect(layer.bbox.h).toBe(60);
    expect(layer.layoutLines).toEqual(["rendered first", "rendered second"]);
  });

  it("skips render and history for no-op transform without changing layer state", () => {
    const layer = setupLayer();
    layer.spans = [{ start: 0, end: 4, fontSize: 12 }];
    const original = structuredClone(layer);
    commitNodesTransform([makeNode(1, 1, 0, 0)], "top-left");
    expect(layer).toEqual(original);
    expect(mocks.canvasRender).not.toHaveBeenCalled();
    expect(mocks.sidebarRender).not.toHaveBeenCalled();
    expect(mocks.snapshot).not.toHaveBeenCalled();
  });

  it("commits edit-mode box resize and layout lines after Alt is released", () => {
    const layer = setupLayer();
    mocks.editingLayerId = "text-1";
    const rect = { width: () => 160, height: () => 72 };
    let sx = 1.5;
    const originalNode = makeNode(1.5, 1);
    const node = {
      ...originalNode,
      findOne: (selector: string) => selector === ".layer-text-box" ? rect
        : selector === ".layer-text-glyphs" ? { text: () => "rendered first\nrendered second" } : undefined,
    } as unknown as Konva.Group;
    (node as unknown as { scaleX: (value?: number) => number }).scaleX = vi.fn((value?: number) => {
      if (value !== undefined) sx = value;
      return sx;
    });
    (node as unknown as { scaleY: (value?: number) => number }).scaleY = vi.fn((value?: number) => value === undefined ? 1 : 1);
    const transformer = createTextTransformer(node);
    const callbacks = (transformer as unknown as { callbacks: Map<string, (event?: { evt?: { altKey?: boolean } }) => void> }).callbacks;
    callbacks.get("transformstart")?.();
    mocks.previewEditorTransform.mockClear();
    callbacks.get("transform")?.({ evt: { altKey: true } });
    expect(mocks.previewEditorTransform).toHaveBeenCalledWith(node, "middle-right");
    callbacks.get("transform")?.({ evt: { altKey: false } });
    callbacks.get("transformend")?.();
    expect(layer.layoutLines).toEqual(["saved line", "second line"]);
    expect(layer.typography.fontSize).toBe(20);
    expect(layer.bbox.w).toBe(240);
    expect(layer.bbox.h).toBe(72);
    expect(mocks.snapshot).toHaveBeenCalledOnce();
    mocks.editingLayerId = null;
  });

  it("round-trips committed layout lines through page JSON serialization", () => {
    setupLayer();
    commitNodesTransform([makeNode(1.5, 1.5)], "top-left");
    const restored = JSON.parse(JSON.stringify(mocks.page)) as Page;
    expect(restored.layers[0].layoutLines).toEqual(["rendered first", "rendered second"]);
  });
});

describe("text layout preservation intent", () => {
  const textLayer = true;
  const cornerAnchor = false;
  const sideAnchor = true;

  it("preserves layout for corner resize in edit mode", () => {
    expect(shouldPreserveTextLayout(false, textLayer, cornerAnchor, true, false)).toBe(true);
  });

  it("preserves layout for corner resize outside edit mode", () => {
    expect(shouldPreserveTextLayout(false, textLayer, cornerAnchor, false, false)).toBe(true);
  });

  it("preserves layout for side resize with latched Alt intent in edit mode", () => {
    expect(shouldPreserveTextLayout(false, textLayer, sideAnchor, true, true)).toBe(true);
  });

  it("preserves layout for side resize with latched Alt intent outside edit mode", () => {
    expect(shouldPreserveTextLayout(false, textLayer, sideAnchor, false, true)).toBe(true);
  });

  it("does not preserve layout for side resize without Alt intent", () => {
    expect(shouldPreserveTextLayout(false, textLayer, sideAnchor, true, false)).toBe(false);
    expect(shouldPreserveTextLayout(false, textLayer, sideAnchor, false, false)).toBe(false);
  });
});

describe("corner resize text scaling", () => {
  it("scales base and span font sizes while preserved layout lines stay unchanged", () => {
    const layoutLines = ["first exact line", "second exact line"];
    const scaledTypographyFontSize = scaleTextSize(20, 1.5);
    const scaledSpanFontSize = scaleTextSize(12, 1.5);

    expect(scaledTypographyFontSize).toBe(30);
    expect(scaledSpanFontSize).toBe(18);
    expect(layoutLines).toEqual(["first exact line", "second exact line"]);
    expect(shouldPreserveTextLayout(false, true, false, false, false)).toBe(true);
  });
});

describe("transform Alt intent", () => {
  it("keeps Alt intent latched when Alt is released before transformend", () => {
    expect(accumulateAltIntent(false, true)).toBe(true);
    expect(accumulateAltIntent(true, false)).toBe(true);
  });

  it("does not preserve intent when Alt was never held", () => {
    expect(accumulateAltIntent(false, false)).toBe(false);
  });
});
