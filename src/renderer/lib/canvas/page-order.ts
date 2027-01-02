import type { PageCrop } from "../../../shared/bridge";

/** Convert a stage pointer to original-image coordinates using the current viewport. */
export function cropPointerToImage(pointer: { x: number; y: number }, offset: { x: number; y: number }, scale: number): { x: number; y: number } {
  return { x: (pointer.x - offset.x) / scale, y: (pointer.y - offset.y) / scale };
}

/** Resize in original-image coordinates, keeping the opposite edge fixed. */
export function resizeCrop(rect: PageCrop, width: number, height: number, hx: number, hy: number, x: number, y: number): PageCrop {
  const right = rect.x + rect.w, bottom = rect.y + rect.h;
  const left = hx < 0 ? Math.max(0, Math.min(right - 1, x)) : rect.x;
  const top = hy < 0 ? Math.max(0, Math.min(bottom - 1, y)) : rect.y;
  const newRight = hx > 0 ? Math.max(left + 1, Math.min(width, x)) : right;
  const newBottom = hy > 0 ? Math.max(top + 1, Math.min(height, y)) : bottom;
  return { x: left, y: top, w: newRight - left, h: newBottom - top };
}

export function reorderPage<T>(pages: T[], fromIdx: number, toIdx: number): boolean {
  if (
    fromIdx === toIdx ||
    fromIdx < 0 ||
    fromIdx >= pages.length ||
    toIdx < 0 ||
    toIdx >= pages.length
  ) {
    return false;
  }
  pages.splice(toIdx, 0, pages.splice(fromIdx, 1)[0]);
  return true;
}
