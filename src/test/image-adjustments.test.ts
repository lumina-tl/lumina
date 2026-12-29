import { afterEach, describe, expect, it, vi } from "vitest";
import { adjustedImageSource, adjustImagePixels, defaultImageAdjustments, imageCompositeOperation, imageFlips, invalidateAdjustedSource } from "../renderer/lib/canvas/image-adjustments";
import type { PageLayer } from "../renderer/types";
import { bipolarFill } from "../renderer/lib/sidebar/image-slider";

describe("image adjustments", () => {
  it("fills bipolar sliders from zero toward the selected value", () => {
    expect(bipolarFill(0, -100, 100)).toEqual({ start: "50%", end: "50%" });
    expect(bipolarFill(-50, -100, 100)).toEqual({ start: "25%", end: "50%" });
    expect(bipolarFill(50, -100, 100)).toEqual({ start: "50%", end: "75%" });
  });
  it("keeps neutral pixels and alpha without mutating input", () => {
    const input = new Uint8ClampedArray([20, 80, 200, 42]);
    const output = adjustImagePixels(input, defaultImageAdjustments());
    expect(output).toEqual(input);
    expect(output).not.toBe(input);
  });
  it("applies exposure and curves while preserving alpha", () => {
    const settings = defaultImageAdjustments();
    settings.basic.exposure = 1;
    settings.curves.enabled = true;
    settings.curves.r = [{ x: 0, y: 255 }, { x: 255, y: 0 }];
    const input = new Uint8ClampedArray([50, 30, 10, 17]);
    expect([...adjustImagePixels(input, settings)]).toEqual([155, 60, 20, 17]);
    expect([...input]).toEqual([50, 30, 10, 17]);
  });
  it("composes fractional channel outputs with the master curve before clamping", () => {
    const settings = defaultImageAdjustments();
    settings.curves.enabled = true;
    settings.curves.r = [{ x: 255, y: 127.5 }, { x: 0, y: 0 }];
    settings.curves.rgb = [{ x: 255, y: 255 }, { x: 0, y: 0 }, { x: 100, y: 150 }];
    const input = new Uint8ClampedArray([3, 1, 3, 9, 5, 5, 255, 18]);
    expect([...adjustImagePixels(input, settings)]).toEqual([2, 2, 4, 9, 4, 8, 255, 18]);
  });
  it("rotates hue and preserves alpha", () => {
    const settings = defaultImageAdjustments();
    settings.color = { ...settings.color, enabled: true, hue: 90 };
    const input = new Uint8ClampedArray([255, 0, 0, 17, 20, 80, 200, 42]);
    expect([...adjustImagePixels(input, settings)]).toEqual([0, 91, 0, 17, 200, 33, 132, 42]);
  });
  it("supports independent flips with legacy mirror fallback", () => {
    expect(imageFlips({ mirror: "horizontal", imageFlipY: true } as PageLayer)).toEqual({ x: true, y: true });
    expect(imageFlips({ mirror: "horizontal", imageFlipX: false } as PageLayer)).toEqual({ x: false, y: false });
    expect(imageCompositeOperation("normal")).toBe("source-over");
    expect(imageCompositeOperation("multiply")).toBe("multiply");
  });
});

describe("adjusted image sources", () => {
  afterEach(() => { vi.unstubAllGlobals(); });

  it("skips canvas allocation for neutral settings, including linear curves", () => {
    const source = { width: 1, height: 1 } as HTMLCanvasElement;
    const settings = defaultImageAdjustments();
    settings.color.tint = 25;
    expect(adjustedImageSource(source, settings)).toBe(source);
    settings.curves.enabled = true;
    expect(adjustedImageSource(source, settings)).toBe(source);
  });

  it("reuses unchanged pixels but not changed settings, sources or dimensions", () => {
    const getImageData = vi.fn(() => ({ data: new Uint8ClampedArray([1, 2, 3, 4]) }));
    const context = { drawImage: vi.fn(), getImageData, putImageData: vi.fn() };
    vi.stubGlobal("HTMLImageElement", class {});
    vi.stubGlobal("document", { createElement: () => ({ getContext: () => context }) });
    const source = { width: 1, height: 1 } as HTMLCanvasElement;
    const settings = defaultImageAdjustments();
    settings.basic.exposure = 1;
    const first = adjustedImageSource(source, settings);
    expect(adjustedImageSource(source, structuredClone(settings))).toBe(first);
    expect(getImageData).toHaveBeenCalledTimes(1);
    settings.basic.exposure = 2;
    const second = adjustedImageSource(source, settings);
    expect(second).not.toBe(first);
    expect(adjustedImageSource({ ...source }, settings)).not.toBe(second);
    source.width = 2;
    expect(adjustedImageSource(source, settings)).not.toBe(second);
    invalidateAdjustedSource(source);
    adjustedImageSource(source, settings);
    expect(getImageData).toHaveBeenCalledTimes(5);
  });
});
