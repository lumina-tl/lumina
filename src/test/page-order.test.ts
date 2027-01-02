import { describe, expect, it } from "vitest";
import { cropPointerToImage, reorderPage, resizeCrop } from "../renderer/lib/canvas/page-order";

describe("crop handle geometry", () => {
  const rect = { x: 20, y: 30, w: 50, h: 40 };
  it("maps pointer through changed pan and zoom before resizing", () => {
    const initial = cropPointerToImage({ x: 140, y: 160 }, { x: 40, y: 60 }, 2);
    const changed = cropPointerToImage({ x: 220, y: 195 }, { x: 70, y: 45 }, 3);
    expect(initial).toEqual({ x: 50, y: 50 });
    expect(changed).toEqual(initial);
    expect(resizeCrop(rect, 100, 100, 1, 1, changed.x, changed.y)).toEqual({ x: 20, y: 30, w: 30, h: 20 });
  });
  it("clamps corner handles to image edges", () => {
    expect(resizeCrop(rect, 100, 100, -1, -1, -20, -5)).toEqual({ x: 0, y: 0, w: 70, h: 70 });
    expect(resizeCrop(rect, 100, 100, 1, 1, 120, 130)).toEqual({ x: 20, y: 30, w: 80, h: 70 });
  });
  it("prevents crossing and keeps inactive axis unchanged", () => {
    expect(resizeCrop(rect, 100, 100, -1, 0, 90, 0)).toEqual({ x: 69, y: 30, w: 1, h: 40 });
    expect(resizeCrop(rect, 100, 100, 0, 1, 0, 0)).toEqual({ x: 20, y: 30, w: 50, h: 1 });
  });
});

describe("page ordering", () => {
  it("moves pages in either direction without changing their identities", () => {
    const pages = ["a", "b", "c"];
    expect(reorderPage(pages, 0, 2)).toBe(true);
    expect(pages).toEqual(["b", "c", "a"]);
    expect(reorderPage(pages, 2, 0)).toBe(true);
    expect(pages).toEqual(["a", "b", "c"]);
  });

  it("leaves page order unchanged for no-op or invalid indices", () => {
    const pages = ["a", "b", "c"];
    for (const [from, to] of [[1, 1], [-1, 0], [0, 3], [3, 0]]) {
      expect(reorderPage(pages, from, to)).toBe(false);
      expect(pages).toEqual(["a", "b", "c"]);
    }
  });
});
