export type Point = { x: number; y: number };
export type Quad = [Point, Point, Point, Point];
export type Handle = { kind: "corner" | "edge"; index: number } | { kind: "interior" };
type Snapshot = { quad: Quad | null; picks: Point[]; margin: number; picking: boolean };
const copy = <T>(value: T): T => structuredClone(value);

export function convex(quad: Quad): boolean {
  const crosses = quad.map((a, i) => {
    const b = quad[(i + 1) % 4], c = quad[(i + 2) % 4];
    return (b.x - a.x) * (c.y - b.y) - (b.y - a.y) * (c.x - b.x);
  });
  return crosses.every(n => n > 1e-7) || crosses.every(n => n < -1e-7);
}

/** State is independent of Konva nodes, so canvas renders cannot destroy it. */
export class PerspectiveSession {
  readonly layerId: string;
  readonly baseline: Quad | null;
  quad: Quad | null;
  picks: Point[] = [];
  picking = false;
  margin = 0;
  lastHandle: Handle = { kind: "corner", index: 0 };
  private undoStack: Snapshot[] = [];
  private gesture: Snapshot | null = null;
  constructor(layerId: string, existing: Quad | null) {
    this.layerId = layerId;
    this.baseline = copy(existing);
    this.quad = copy(existing);
  }
  private snapshot(): Snapshot { return copy({ quad: this.quad, picks: this.picks, margin: this.margin, picking: this.picking }); }
  private restore(s: Snapshot): void { this.quad = copy(s.quad); this.picks = copy(s.picks); this.margin = s.margin; this.picking = s.picking; }
  private record(before: Snapshot): void {
    if (JSON.stringify(before) !== JSON.stringify(this.snapshot())) this.undoStack.push(before);
  }
  startPicking(): void { this.picks = []; this.picking = true; }
  stopPicking(): void { this.picks = []; this.picking = false; }
  pickAgain(): void { this.startPicking(); }
  pick(point: Point, order: (points: Point[]) => Quad | null, text: boolean): boolean {
    if (!this.picking || this.picks.length >= 4) return false;
    const before = this.snapshot();
    const next = [...this.picks, copy(point)];
    if (next.length === 4) {
      const quad = order(next);
      if (!quad || !convex(quad)) return false;
      this.quad = copy(quad);
      this.margin = text ? 0.08 : 0;
      this.picks = [];
      this.picking = false;
    } else this.picks = next;
    this.record(before);
    return true;
  }
  reset(quad: Quad): void { if (!convex(quad)) return; const before = this.snapshot(); this.quad = copy(quad); this.picks = []; this.picking = false; this.margin = 0; this.record(before); }
  manual(quad: Quad): void { if (!convex(quad)) return; const before = this.snapshot(); this.quad = copy(quad); this.picks = []; this.margin = 0; this.record(before); }
  setMargin(value: number): void { if (!Number.isFinite(value)) return; const before = this.snapshot(); this.margin = Math.max(0, Math.min(0.25, value)); this.record(before); }
  beginMove(handle: Handle): void { if (!this.quad) return; this.lastHandle = copy(handle); this.gesture = this.snapshot(); }
  move(dx: number, dy: number, shift = false, alt = false): boolean {
    if (!this.gesture?.quad || !Number.isFinite(dx) || !Number.isFinite(dy)) return false;
    if (shift) { if (Math.abs(dx) >= Math.abs(dy)) dy = 0; else dx = 0; }
    const next = copy(this.gesture.quad), handle = this.lastHandle;
    const move = (i: number, x: number, y: number) => { next[i].x += x; next[i].y += y; };
    if (handle.kind === "interior") next.forEach((_, i) => move(i, dx, dy));
    else if (handle.kind === "edge") { move(handle.index, dx, dy); move((handle.index + 1) % 4, dx, dy); }
    else { move(handle.index, dx, dy); if (alt) move([1, 0, 3, 2][handle.index], -dx, dy); }
    if (!convex(next)) return false;
    this.quad = next;
    return true;
  }
  endMove(): void { if (this.gesture) this.record(this.gesture); this.gesture = null; }
  nudge(dx: number, dy: number): boolean { this.beginMove(this.lastHandle); const ok = this.move(dx, dy); this.endMove(); return ok; }
  canUndo(): boolean { return this.undoStack.length > 0 || this.gesture !== null; }
  undo(): boolean { if (this.gesture) this.endMove(); const before = this.undoStack.pop(); if (!before) return false; this.restore(before); return true; }
}
