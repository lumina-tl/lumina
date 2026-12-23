import { describe, expect, it } from "vitest";
import { textInsertionIndex } from "../renderer/lib/canvas/tools/text/layer-order";
import type { PageLayer } from "../renderer/types";

function layer(x: number, y: number, w = 10, h = 10): PageLayer {
  return { id: `object-${x}-${y}`, type: "shape", bbox: { x, y, w, h } } as PageLayer;
}

describe("new text layer order", () => {
  it("inserts between spatially adjacent objects without reordering existing layers", () => {
    const layers = [layer(0, 0), layer(0, 100)];
    expect(textInsertionIndex(layers, { x: 0, y: 50, w: 10, h: 10 })).toBe(1);
    expect(textInsertionIndex(layers, { x: 0, y: -20, w: 10, h: 10 })).toBe(0);
    expect(textInsertionIndex(layers, { x: 0, y: 120, w: 10, h: 10 })).toBe(2);
    expect(textInsertionIndex([], { x: 0, y: 0, w: 10, h: 10 })).toBe(0);
  });

  it("uses horizontal position for equal vertical centers", () => {
    expect(textInsertionIndex([layer(0, 0), layer(100, 0)], { x: 50, y: 0, w: 10, h: 10 })).toBe(1);
  });

  it("keeps new text above generative fill even without overlap", () => {
    const fill = { ...layer(0, 0), id: "generative-fill-1", type: "image" } as PageLayer;
    expect(textInsertionIndex([layer(0, 0), fill], { x: 0, y: 100, w: 10, h: 10 })).toBe(1);
  });

  it("places text above every overlapping object even when spatial order differs", () => {
    const layers = [layer(0, 100), layer(0, 0), layer(0, 40, 30, 30)];
    expect(textInsertionIndex(layers, { x: 0, y: 95, w: 10, h: 10 })).toBe(0);
    expect(textInsertionIndex(layers, { x: 5, y: 45, w: 10, h: 10 })).toBe(2);
  });
});
