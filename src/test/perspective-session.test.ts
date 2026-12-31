import { describe, expect, it } from "vitest";
import { PerspectiveSession, type Quad } from "../renderer/lib/canvas/tools/text/perspective-session";

const square: Quad = [{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 100, y: 100 }, { x: 0, y: 100 }];

describe("perspective session", () => {
  it("rejects invalid fourth point and assigns text margin", () => {
    const s = new PerspectiveSession("a", null);
    s.startPicking();
    for (const p of square.slice(0, 3)) expect(s.pick(p, () => null, true)).toBe(true);
    expect(s.pick({ x: 50, y: 0 }, () => null, true)).toBe(false);
    expect(s.picks).toHaveLength(3);
    expect(s.pick(square[3], () => square, true)).toBe(true);
    expect(s.margin).toBe(0.08);
    expect(s.undo()).toBe(true);
    expect(s.quad).toBeNull();
  });
  it("moves edges, constrains axes and undoes one gesture", () => {
    const s = new PerspectiveSession("a", square);
    s.beginMove({ kind: "edge", index: 0 });
    s.move(5, 10, true); s.move(7, 20, true); s.endMove();
    expect(s.quad?.[0]).toEqual({ x: 0, y: 20 });
    expect(s.quad?.[1]).toEqual({ x: 100, y: 20 });
    expect(s.undo()).toBe(true);
    expect(s.quad).toEqual(square);
    expect(s.undo()).toBe(false);
  });
  it("mirrors corners and keeps last convex position", () => {
    const s = new PerspectiveSession("a", square);
    s.beginMove({ kind: "corner", index: 0 });
    expect(s.move(10, 5, false, true)).toBe(true);
    expect(s.quad?.[1]).toEqual({ x: 90, y: 5 });
    expect(s.move(200, 200)).toBe(false);
    expect(s.quad?.[0]).toEqual({ x: 10, y: 5 });
    s.endMove();
  });
  it("clamps margin, nudges last handle, and isolates baseline", () => {
    const s = new PerspectiveSession("a", square);
    s.setMargin(1); expect(s.margin).toBe(0.25);
    s.beginMove({ kind: "interior" }); s.endMove(); s.nudge(10, 0);
    expect(s.quad?.[0].x).toBe(10); expect(s.baseline).toEqual(square);
    s.undo(); s.undo(); expect(s.margin).toBe(0);
  });
});
