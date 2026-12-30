import { describe, expect, it } from "vitest";
import { inverseHomography, isConvexPerspective, limitedPerspectiveScale, perspectiveOutputBounds } from "../renderer/lib/canvas/tools/text/perspective-math";

describe("perspective geometry", () => {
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

