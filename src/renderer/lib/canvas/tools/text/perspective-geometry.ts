import type { PageLayer } from "../../../../types";

export type Point = { x: number; y: number };
export type Quad = [Point, Point, Point, Point];

/** Sort a strictly convex set of four image-space points clockwise. */
export function orderQuad(points: Point[]): Quad | null {
  if (points.length !== 4 || points.some((p) => !Number.isFinite(p.x) || !Number.isFinite(p.y))) return null;
  const center = points.reduce((sum, p) => ({ x: sum.x + p.x / 4, y: sum.y + p.y / 4 }), { x: 0, y: 0 });
  const sorted = [...points].sort((a, b) =>
    Math.atan2(a.y - center.y, a.x - center.x) - Math.atan2(b.y - center.y, b.x - center.x),
  );
  for (let i = 0; i < 4; i++) {
    const a = sorted[i], b = sorted[(i + 1) % 4], c = sorted[(i + 2) % 4];
    if ((b.x - a.x) * (c.y - b.y) - (b.y - a.y) * (c.x - b.x) <= 0) return null;
  }
  // Use the upper-left diagonal, with deterministic ties for diamonds.
  let first = 0;
  for (let i = 1; i < 4; i++) {
    const p = sorted[i], q = sorted[first];
    if (p.x + p.y < q.x + q.y || (p.x + p.y === q.x + q.y && p.y < q.y)) first = i;
  }
  return [sorted[first], sorted[(first + 1) % 4], sorted[(first + 2) % 4], sorted[(first + 3) % 4]];
}

/** Map an inset unit square through the square-to-quad homography. */
export function insetQuad(quad: Quad, margin: number): Quad {
  const m = Number.isFinite(margin) ? Math.max(0, Math.min(0.25, margin)) : 0;
  const [a, b, c, d] = quad;
  const dx1 = b.x - c.x, dx2 = d.x - c.x, dx3 = a.x - b.x + c.x - d.x;
  const dy1 = b.y - c.y, dy2 = d.y - c.y, dy3 = a.y - b.y + c.y - d.y;
  const determinant = dx1 * dy2 - dx2 * dy1;
  const g = determinant === 0 ? 0 : (dx3 * dy2 - dx2 * dy3) / determinant;
  const h = determinant === 0 ? 0 : (dx1 * dy3 - dx3 * dy1) / determinant;
  const map = (u: number, v: number): Point => {
    const denominator = g * u + h * v + 1;
    return {
      x: ((b.x - a.x + g * b.x) * u + (d.x - a.x + h * d.x) * v + a.x) / denominator,
      y: ((b.y - a.y + g * b.y) * u + (d.y - a.y + h * d.y) * v + a.y) / denominator,
    };
  };
  return [map(m, m), map(1 - m, m), map(1 - m, 1 - m), map(m, 1 - m)];
}

/** Place a layer at the average corner center, preserving image and shape sizes. */
export function placeQuad(layer: PageLayer, quad: Quad): void {
  const center = quad.reduce((sum, p) => ({ x: sum.x + p.x / 4, y: sum.y + p.y / 4 }), { x: 0, y: 0 });
  const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);
  const isText = layer.type === "text-dialogue" || layer.type === "text-free";
  const w = isText ? (distance(quad[0], quad[1]) + distance(quad[3], quad[2])) / 2 : layer.bbox.w;
  const h = isText ? (distance(quad[0], quad[3]) + distance(quad[1], quad[2])) / 2 : layer.bbox.h;
  const x = center.x - w / 2, y = center.y - h / 2;
  const dx = x - layer.bbox.x, dy = y - layer.bbox.y;
  if (layer.type === "shape" && layer.pathNodes) {
    for (const pt of layer.pathNodes) {
      pt.x += dx; pt.y += dy;
      if (pt.inX !== undefined) pt.inX += dx;
      if (pt.inY !== undefined) pt.inY += dy;
      if (pt.outX !== undefined) pt.outX += dx;
      if (pt.outY !== undefined) pt.outY += dy;
    }
  }
  Object.assign(layer.bbox, { x, y, w, h, rotation: 0 });
  layer.typography.rotation = 0;
  if (isText) {
    delete layer.wrapWidth;
    delete layer.layoutLines;
    if (layer.autoFit) layer.typography.fontSize = null;
  }
  layer.perspective = quad.map((p) => [(p.x - x) / w, (p.y - y) / h]) as PageLayer["perspective"];
}
