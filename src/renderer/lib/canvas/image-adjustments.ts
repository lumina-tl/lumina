import type { CurvePoint, ImageAdjustments, ImageBlendMode, PageLayer } from "../../types";

export function defaultImageAdjustments(): ImageAdjustments {
  const identity = (): CurvePoint[] => [{ x: 0, y: 0 }, { x: 255, y: 255 }];
  return {
    basic: { exposure: 0, brightness: 0, contrast: 0, saturation: 0 },
    color: { enabled: false, temperature: 0, tint: 0, hue: 0 },
    curves: { enabled: false, rgb: identity(), r: identity(), g: identity(), b: identity() },
  };
}

const clamp = (n: number): number => Math.max(0, Math.min(255, n));
const finite = (n: number | undefined): number => Number.isFinite(n) ? n! : 0;

function curve(points: CurvePoint[] | undefined, value: number): number {
  const sorted = (points ?? []).filter(p => Number.isFinite(p.x) && Number.isFinite(p.y))
    .map(p => ({ x: clamp(p.x), y: clamp(p.y) })).sort((a, b) => a.x - b.x);
  if (!sorted.length) return value;
  if (value <= sorted[0].x) return sorted[0].y;
  for (let i = 1; i < sorted.length; i++) {
    if (value <= sorted[i].x) {
      const a = sorted[i - 1], b = sorted[i];
      return b.x === a.x ? b.y : a.y + (b.y - a.y) * (value - a.x) / (b.x - a.x);
    }
  }
  return sorted[sorted.length - 1].y;
}

/** Returns new pixel data; input and alpha remain unchanged. Values use percentages except exposure (stops) and hue (degrees). */
export function adjustImagePixels(data: Uint8ClampedArray, adjustments?: ImageAdjustments): Uint8ClampedArray {
  const out = new Uint8ClampedArray(data);
  if (!adjustments) return out;
  const basic = adjustments.basic;
  const color = adjustments.color;
  const curves = adjustments.curves;
  const exposure = Math.pow(2, Math.max(-10, Math.min(10, finite(basic?.exposure))));
  const brightness = finite(basic?.brightness) * 2.55;
  const contrast = Math.max(0, 1 + finite(basic?.contrast) / 100);
  const saturation = Math.max(0, 1 + finite(basic?.saturation) / 100);
  const angle = color?.enabled ? finite(color.hue) * Math.PI / 180 : 0;
  const cos = Math.cos(angle), sin = Math.sin(angle);
  const temperature = color?.enabled ? finite(color.temperature) * 2.55 : 0;
  const tint = color?.enabled ? finite(color.tint) * 2.55 : 0;
  const tables = curves?.enabled ? [curves.r, curves.g, curves.b].map(channel =>
    Array.from({ length: 256 }, (_, i) => curve(curves.rgb, curve(channel, i)))) : null;
  for (let i = 0; i + 3 < out.length; i += 4) {
    let r = (data[i] * exposure - 127.5) * contrast + 127.5 + brightness + temperature + tint / 2;
    let g = (data[i + 1] * exposure - 127.5) * contrast + 127.5 + brightness - tint;
    let b = (data[i + 2] * exposure - 127.5) * contrast + 127.5 + brightness - temperature + tint / 2;
    const l = 0.213 * r + 0.715 * g + 0.072 * b;
    r = l + (r - l) * saturation; g = l + (g - l) * saturation; b = l + (b - l) * saturation;
    if (angle !== 0) {
      const nr = (.213 + cos * .787 - sin * .213) * r + (.715 - cos * .715 - sin * .715) * g + (.072 - cos * .072 + sin * .928) * b;
      const ng = (.213 - cos * .213 + sin * .143) * r + (.715 + cos * .285 + sin * .140) * g + (.072 - cos * .072 - sin * .283) * b;
      const nb = (.213 - cos * .213 - sin * .787) * r + (.715 - cos * .715 + sin * .715) * g + (.072 + cos * .928 + sin * .072) * b;
      r = nr; g = ng; b = nb;
    }
    out[i] = tables ? tables[0][Math.round(clamp(r))] : clamp(r);
    out[i + 1] = tables ? tables[1][Math.round(clamp(g))] : clamp(g);
    out[i + 2] = tables ? tables[2][Math.round(clamp(b))] : clamp(b);
  }
  return out;
}

export function adjustedImageSource(source: HTMLCanvasElement | HTMLImageElement, adjustments?: ImageAdjustments): HTMLCanvasElement | HTMLImageElement {
  if (!adjustments) return source;
  const width = source instanceof HTMLImageElement ? source.naturalWidth : source.width;
  const height = source instanceof HTMLImageElement ? source.naturalHeight : source.height;
  if (!width || !height) return source;
  const canvas = document.createElement("canvas");
  canvas.width = width; canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) return source;
  ctx.drawImage(source, 0, 0);
  const image = ctx.getImageData(0, 0, width, height);
  image.data.set(adjustImagePixels(image.data, adjustments));
  ctx.putImageData(image, 0, 0);
  return canvas;
}

export function imageFlips(layer: PageLayer): { x: boolean; y: boolean } {
  return { x: layer.imageFlipX ?? layer.mirror === "horizontal", y: layer.imageFlipY ?? layer.mirror === "vertical" };
}

export function imageCompositeOperation(mode?: ImageBlendMode): GlobalCompositeOperation {
  return mode && mode !== "normal" ? mode : "source-over";
}
