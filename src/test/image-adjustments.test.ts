import { describe, expect, it } from "vitest";
import { adjustImagePixels, defaultImageAdjustments, imageCompositeOperation, imageFlips } from "../renderer/lib/canvas/image-adjustments";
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
  it("supports independent flips with legacy mirror fallback", () => {
    expect(imageFlips({ mirror: "horizontal", imageFlipY: true } as PageLayer)).toEqual({ x: true, y: true });
    expect(imageFlips({ mirror: "horizontal", imageFlipX: false } as PageLayer)).toEqual({ x: false, y: false });
    expect(imageCompositeOperation("normal")).toBe("source-over");
    expect(imageCompositeOperation("multiply")).toBe("multiply");
  });
});
