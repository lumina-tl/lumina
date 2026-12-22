export function bipolarFill(value: number, min: number, max: number): { start: string; end: string } {
  const center = Math.max(0, Math.min(100, (0 - min) / (max - min) * 100));
  const position = Math.max(0, Math.min(100, (value - min) / (max - min) * 100));
  return { start: `${Math.min(center, position)}%`, end: `${Math.max(center, position)}%` };
}
