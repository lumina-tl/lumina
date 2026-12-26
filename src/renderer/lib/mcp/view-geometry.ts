export interface Rect { x: number; y: number; w: number; h: number }
export interface PageTile extends Rect { index: number }
export interface RegionLegend { number: number; region_id: string }

export function regionLegend(ids: string[]): RegionLegend[] {
  return ids.map((region_id, index) => ({ number: index + 1, region_id }));
}

export function imageMetadataContent(metadata: Record<string, unknown>): { type: "text"; text: string } {
  return { type: "text", text: JSON.stringify(metadata) };
}

export function pageTiles(width: number, height: number, maxEdge = 1568, overlap = 128): PageTile[] {
  const scale = Math.min(1, maxEdge / width);
  const tileHeight = Math.min(height, Math.floor(maxEdge / scale));
  if (tileHeight >= height) return [{ index: 0, x: 0, y: 0, w: width, h: height }];
  const step = Math.max(1, Math.floor(tileHeight - overlap / scale));
  const tiles: PageTile[] = [];
  for (let y = 0; y < height; y += step) {
    const h = Math.min(tileHeight, height - y);
    tiles.push({ index: tiles.length, x: 0, y, w: width, h });
    if (y + h >= height) break;
  }
  return tiles;
}

export function toImageRect(rect: Rect, scaleX: number, scaleY: number): Rect {
  return { x: rect.x * scaleX, y: rect.y * scaleY, w: rect.w * scaleX, h: rect.h * scaleY };
}

export function containRect(sourceWidth: number, sourceHeight: number, bounds: Rect): Rect {
  const scale = Math.min(bounds.w / sourceWidth, bounds.h / sourceHeight);
  const w = sourceWidth * scale;
  const h = sourceHeight * scale;
  return { x: bounds.x + (bounds.w - w) / 2, y: bounds.y + (bounds.h - h) / 2, w, h };
}

export function intersectRect(a: Rect, b: Rect): Rect | null {
  const x = Math.max(a.x, b.x), y = Math.max(a.y, b.y);
  const right = Math.min(a.x + a.w, b.x + b.w), bottom = Math.min(a.y + a.h, b.y + b.h);
  return right > x && bottom > y ? { x, y, w: right - x, h: bottom - y } : null;
}
