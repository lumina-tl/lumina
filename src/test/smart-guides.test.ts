import { describe, expect, it } from "vitest";
import { findSnap, type Rect } from "../renderer/lib/canvas/smart-guides";

const rect = (x: number, y: number, w: number, h: number): Rect => ({ x, y, w, h });

describe("findSnap", () => {
  it("snaps aligned edges and centers", () => {
    expect(findSnap([rect(10, 10, 20, 20)], [rect(35, 10, 20, 20)], 6).dx).toBe(5);
    expect(findSnap([rect(10, 10, 20, 20)], [rect(15, 35, 20, 20)], 6).guideY).toBe(35);
  });
  it("snaps within threshold but not beyond", () => {
    expect(findSnap([rect(0, 0, 10, 10)], [rect(15, 0, 10, 10)], 6).dx).toBe(5);
    expect(findSnap([rect(0, 0, 10, 10)], [rect(17, 0, 10, 10)], 6).dx).toBe(0);
  });
  it("chooses closest candidate and returns no snap without candidates", () => {
    expect(findSnap([rect(0, 0, 10, 10)], [rect(16, 0, 1, 1), rect(13, 0, 1, 1)], 6).dx).toBe(3);
    expect(findSnap([rect(0, 0, 10, 10)], [], 6)).toEqual({ dx: 0, dy: 0, guideX: null, guideY: null, spanX: null, spanY: null });
  });
  it("uses combined bounds for multiple moving rects and snaps axes independently", () => {
    const result = findSnap([rect(0, 0, 10, 10), rect(30, 20, 10, 10)], [rect(43, 33, 10, 10)], 4);
    expect(result.dx).toBe(3);
    expect(result.dy).toBe(3);
    expect(result.spanX).toEqual({ y1: 0, y2: 43 });
    expect(result.spanY).toEqual({ x1: 0, x2: 53 });
  });
  it("uses moving bounds for full-page candidate spans", () => {
    const result = findSnap([rect(0, 20, 10, 10)], [{ ...rect(0, 0, 100, 100), fullPage: true }], 1);
    expect(result.guideX).toBe(0);
    expect(result.spanX).toEqual({ y1: 20, y2: 30 });
    expect(result.spanY).toBeNull();
  });
});
