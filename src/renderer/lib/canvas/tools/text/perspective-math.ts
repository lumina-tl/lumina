import type { PageLayer } from "../../../../types";

export function limitedPerspectiveScale(width: number, height: number, scale: number, maxTextureSize: number): number {
  const side = Math.floor(Math.min(4096, maxTextureSize));
  if (![width, height, scale, side].every(Number.isFinite) || width <= 0 || height <= 0 || scale <= 0 || side < 1) return 0;
  return Math.min(scale, side / width, side / height, Math.sqrt(16_777_216 / (width * height)));
}

function cross(a: [number, number], b: [number, number], c: [number, number]): number {
  return (b[0] - a[0]) * (c[1] - b[1]) - (b[1] - a[1]) * (c[0] - b[0]);
}

export function isConvexPerspective(points: PageLayer["perspective"]): boolean {
  if (!points) return false;
  const signs = points.map((p, i) => cross(p, points[(i + 1) % 4], points[(i + 2) % 4]));
  return signs.every((n) => n > 0.0001) || signs.every((n) => n < -0.0001);
}

export function perspectiveOutputBounds(points: Array<{ x: number; y: number }>): { x: number; y: number; width: number; height: number } {
  const xs = points.map(({ x }) => x);
  const ys = points.map(({ y }) => y);
  return { x: Math.min(...xs), y: Math.min(...ys), width: Math.max(...xs) - Math.min(...xs), height: Math.max(...ys) - Math.min(...ys) };
}

export function inverseHomography(q: Array<{ x: number; y: number }>): number[] {
  const a: number[][] = [];
  const b: number[] = [];
  const uv = [[0, 0], [1, 0], [1, 1], [0, 1]];
  q.forEach(({ x, y }, i) => {
    const [u, v] = uv[i];
    a.push([u, v, 1, 0, 0, 0, -x * u, -x * v], [0, 0, 0, u, v, 1, -y * u, -y * v]);
    b.push(x, y);
  });
  for (let i = 0; i < 8; i++) {
    let pivot = i;
    for (let j = i + 1; j < 8; j++) if (Math.abs(a[j][i]) > Math.abs(a[pivot][i])) pivot = j;
    [a[i], a[pivot]] = [a[pivot], a[i]]; [b[i], b[pivot]] = [b[pivot], b[i]];
    const d = a[i][i];
    if (Math.abs(d) < 1e-10) throw new Error("Degenerate perspective quad");
    for (let k = i; k < 8; k++) a[i][k] /= d;
    b[i] /= d;
    for (let j = 0; j < 8; j++) if (j !== i) {
      const f = a[j][i];
      for (let k = i; k < 8; k++) a[j][k] -= f * a[i][k];
      b[j] -= f * b[i];
    }
  }
  const m = [...b, 1];
  const det = m[0] * (m[4] * m[8] - m[5] * m[7]) - m[1] * (m[3] * m[8] - m[5] * m[6]) + m[2] * (m[3] * m[7] - m[4] * m[6]);
  if (Math.abs(det) < 1e-10) throw new Error("Degenerate perspective quad");
  return [
    (m[4] * m[8] - m[5] * m[7]) / det, (m[2] * m[7] - m[1] * m[8]) / det, (m[1] * m[5] - m[2] * m[4]) / det,
    (m[5] * m[6] - m[3] * m[8]) / det, (m[0] * m[8] - m[2] * m[6]) / det, (m[2] * m[3] - m[0] * m[5]) / det,
    (m[3] * m[7] - m[4] * m[6]) / det, (m[1] * m[6] - m[0] * m[7]) / det, (m[0] * m[4] - m[1] * m[3]) / det,
  ];}

