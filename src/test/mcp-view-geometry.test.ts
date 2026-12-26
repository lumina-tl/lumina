import { describe, expect, it } from "vitest";
import { intersectRect, pageTiles, toImageRect } from "../renderer/lib/mcp/view-geometry";

describe("MCP view geometry", () => {
  it("converts view coordinates to image coordinates", () => {
    expect(toImageRect({ x: 10, y: 20, w: 30, h: 40 }, 2, 1.5)).toEqual({ x: 20, y: 30, w: 60, h: 60 });
    expect(intersectRect({ x: -5, y: 5, w: 20, h: 20 }, { x: 0, y: 0, w: 10, h: 10 })).toEqual({ x: 0, y: 5, w: 10, h: 5 });
  });

  it("tiles tall pages with overlap and bounded scaled output", () => {
    const tiles = pageTiles(1000, 5000, 1568, 128);
    expect(tiles.length).toBeGreaterThan(1);
    expect(tiles[0].y).toBe(0);
    expect(tiles[1].y).toBeLessThan(tiles[0].h);
    expect(tiles.at(-1)!.y + tiles.at(-1)!.h).toBe(5000);
    expect(pageTiles(900, 1200)).toEqual([{ index: 0, x: 0, y: 0, w: 900, h: 1200 }]);
  });
});
