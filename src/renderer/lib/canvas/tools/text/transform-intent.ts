export function shouldPreserveTextLayout(
  pureRotate: boolean,
  isTextLayer: boolean,
  sideAnchor: boolean,
): boolean {
  return !pureRotate && isTextLayer && !sideAnchor;
}

export function scaleTextSize(size: number, scale: number): number {
  return Math.max(4, Math.round(size * scale * 10) / 10);
}
