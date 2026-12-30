import { describe, expect, it } from "vitest";
import { defaultTypography, type PageLayer } from "../renderer/types";
import { insetQuad, orderQuad, placeQuad, type Quad } from "../renderer/lib/canvas/tools/text/perspective-geometry";

const quad: Quad = [{ x: 20, y: 10 }, { x: 100, y: 20 }, { x: 140, y: 100 }, { x: 0, y: 90 }];
const layer = (type: PageLayer["type"]): PageLayer => ({
  id: "a", type, bbox: { x: 5, y: 6, w: 40, h: 30, rotation: 25 },
  typography: { ...defaultTypography(), rotation: 25, fontSize: 18 }, visible: true, opacity: 1,
});

describe("perspective geometry", () => {
  it("orders all permutations clockwise and rejects concave, duplicate and collinear points", () => {
    for (let a = 0; a < 4; a++) for (let b = 0; b < 4; b++) for (let c = 0; c < 4; c++) for (let d = 0; d < 4; d++) {
      if (new Set([a, b, c, d]).size === 4) expect(orderQuad([quad[a], quad[b], quad[c], quad[d]])).toEqual(quad);
    }
    expect(orderQuad([quad[0], quad[1], quad[2], { x: 60, y: 40 }])).toBeNull();
    expect(orderQuad([quad[0], quad[0], quad[2], quad[3]])).toBeNull();
    expect(orderQuad([{ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 2, y: 0 }, { x: 0, y: 1 }])).toBeNull();
    expect(orderQuad([{ x: NaN, y: 0 }, ...quad.slice(1)])).toBeNull();
  });

  it("insets projectively and clamps margins", () => {
    const trapezoid: Quad = [{ x: 25, y: 0 }, { x: 75, y: 0 }, { x: 100, y: 100 }, { x: 0, y: 100 }];
    const inset = insetQuad(trapezoid, 0.25);
    expect(inset[0].x).toBeCloseTo(250 / 7);
    expect(inset[0].y).toBeCloseTo(100 / 7);
    expect(inset[2].x).toBeCloseTo(70);
    expect(inset[2].y).toBeCloseTo(60);
    expect(insetQuad(trapezoid, -1)).toEqual(insetQuad(trapezoid, 0));
    expect(insetQuad(trapezoid, 1)).toEqual(inset);
  });

  it("sizes text, clears layout and normalizes global points", () => {
    const text = layer("text-free");
    text.autoFit = true; text.wrapWidth = 20; text.layoutLines = ["test"];
    placeQuad(text, quad);
    expect(text.bbox.w).toBeCloseTo((Math.hypot(80, 10) + Math.hypot(140, 10)) / 2);
    expect(text.bbox.h).toBeCloseTo((Math.hypot(20, 80) + Math.hypot(40, 80)) / 2);
    expect(text.bbox.x + text.bbox.w / 2).toBe(65);
    expect(text.bbox.y + text.bbox.h / 2).toBe(55);
    expect(text.bbox.rotation).toBe(0); expect(text.typography.rotation).toBe(0);
    expect(text.typography.fontSize).toBeNull(); expect(text.wrapWidth).toBeUndefined(); expect(text.layoutLines).toBeUndefined();
    quad.forEach((p, i) => {
      expect(text.bbox.x + text.perspective![i][0] * text.bbox.w).toBeCloseTo(p.x);
      expect(text.bbox.y + text.perspective![i][1] * text.bbox.h).toBeCloseTo(p.y);
    });
    const fixed = layer("text-dialogue"); placeQuad(fixed, quad); expect(fixed.typography.fontSize).toBe(18);
  });

  it("keeps image and shape sizes and translates shape control points", () => {
    const image = layer("image"); placeQuad(image, quad);
    expect(image.bbox).toEqual({ x: 45, y: 40, w: 40, h: 30, rotation: 0 });
    const shape = layer("shape");
    shape.pathNodes = [{ x: 5, y: 6, inX: 4, inY: 3, outX: 7, outY: 8 }];
    placeQuad(shape, quad);
    expect(shape.bbox).toEqual(image.bbox);
    expect(shape.pathNodes).toEqual([{ x: 45, y: 40, inX: 44, inY: 37, outX: 47, outY: 42 }]);
  });
});
