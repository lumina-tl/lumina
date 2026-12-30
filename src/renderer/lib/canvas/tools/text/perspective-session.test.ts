import { describe, expect, it } from "vitest";
import { PerspectiveSession, type Point, type Quad } from "./perspective-session";

const quad: Quad = [
  { x: 10, y: 10 },
  { x: 90, y: 10 },
  { x: 90, y: 50 },
  { x: 10, y: 50 },
];
const order = (points: Point[]): Quad | null => points.length === 4 ? points as Quad : null;

describe("PerspectiveSession pick mode", () => {
  it("keeps existing quad while picking and replaces it after four valid points", () => {
    const session = new PerspectiveSession("layer", quad);
    session.startPicking();
    expect(session.quad).toEqual(quad);
    expect(session.picking).toBe(true);

    for (const point of [{ x: 20, y: 20 }, { x: 80, y: 20 }, { x: 80, y: 40 }, { x: 20, y: 40 }]) {
      expect(session.pick(point, order, false)).toBe(true);
    }

    expect(session.picking).toBe(false);
    expect(session.picks).toEqual([]);
    expect(session.quad).toEqual([
      { x: 20, y: 20 }, { x: 80, y: 20 }, { x: 80, y: 40 }, { x: 20, y: 40 },
    ]);
  });

  it("cancels picking without discarding previous quad", () => {
    const session = new PerspectiveSession("layer", quad);
    session.startPicking();
    session.pick({ x: 20, y: 20 }, order, false);
    session.stopPicking();
    expect(session.picking).toBe(false);
    expect(session.picks).toEqual([]);
    expect(session.quad).toEqual(quad);
  });
});
