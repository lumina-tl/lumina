import { describe, expect, it } from "vitest";
import { containRect, imageMetadataContent, intersectRect, pageTiles, regionLegend, toImageRect } from "../renderer/lib/mcp/view-geometry";

describe("MCP view geometry", () => {
  it("converts view coordinates to image coordinates", () => {
    expect(toImageRect({ x: 10, y: 20, w: 30, h: 40 }, 2, 1.5)).toEqual({ x: 20, y: 30, w: 60, h: 60 });
    expect(intersectRect({ x: -5, y: 5, w: 20, h: 20 }, { x: 0, y: 0, w: 10, h: 10 })).toEqual({ x: 0, y: 5, w: 10, h: 5 });
  });

  it("serializes image metadata as an MCP text content block", () => {
    expect(imageMetadataContent({ scale: 0.5, crop_origin: { x: 12, y: 24 } })).toEqual({ type: "text", text: '{"scale":0.5,"crop_origin":{"x":12,"y":24}}' });
  });

  it("numbers page regions consistently for page and boxes legend", () => {
    expect(regionLegend(["r1", "r2"])).toEqual([{ number: 1, region_id: "r1" }, { number: 2, region_id: "r2" }]);
  });

  it("fits text crops without distorting aspect ratio", () => {
    const tall = containRect(100, 300, { x: 0, y: 0, w: 304, h: 204 });
    expect(tall.w / tall.h).toBeCloseTo(1 / 3);
    expect(tall.x).toBeGreaterThan(0);
    const fitted = containRect(300, 100, { x: 0, y: 0, w: 304, h: 204 });
    expect(fitted.w / fitted.h).toBeCloseTo(3);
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
