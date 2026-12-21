/** Latch Alt intent until a text transform commits. */
export function accumulateAltIntent(previous: boolean, altKey: boolean): boolean {
  return previous || altKey;
}

export function shouldPreserveTextLayout(
  pureRotate: boolean,
  isTextLayer: boolean,
  sideAnchor: boolean,
  editing: boolean,
  altKey: boolean,
): boolean {
  return !pureRotate && isTextLayer && (!sideAnchor || altKey);
}

export function scaleTextSize(size: number, scale: number): number {
  return Math.max(4, Math.round(size * scale * 10) / 10);
}
