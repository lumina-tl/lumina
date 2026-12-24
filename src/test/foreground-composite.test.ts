import { afterEach, describe, expect, it, vi } from "vitest";
import type { PageLayer } from "../renderer/types";
import { drawForegroundImages } from "../renderer/lib/canvas/tools/select/actions/foreground-composite";

vi.mock("../renderer/lib/canvas/tools/text/perspective", () => ({ warpPerspective: vi.fn() }));

class CanvasSource {}
class ImageSource {}

afterEach(() => vi.unstubAllGlobals());

describe("foreground image composite", () => {
  it("draws visible images back to front with their transforms and blending, excluding other layers", () => {
    vi.stubGlobal("HTMLCanvasElement", CanvasSource);
    vi.stubGlobal("HTMLImageElement", ImageSource);
    const calls: unknown[][] = [];
    const ctx = {
      globalAlpha: 1,
      globalCompositeOperation: "source-over",
      save: vi.fn(), restore: vi.fn(),
      translate: vi.fn(), rotate: vi.fn(), scale: vi.fn(),
      drawImage: vi.fn((...args: unknown[]) => calls.push([ctx.globalAlpha, ctx.globalCompositeOperation, ...args])),
    } as unknown as CanvasRenderingContext2D;
    const top = new CanvasSource();
    const bottom = new CanvasSource();
    const layer = (overrides: object) => ({
      type: "image", visible: true, bbox: { x: 10, y: 20, w: 30, h: 40 }, ...overrides,
    }) as PageLayer;
    drawForegroundImages(ctx, [
      layer({ imageCanvas: top, opacity: 0.5, blendMode: "multiply", imageFlipX: true, typography: { rotation: 90 } }),
      layer({ type: "text-free", imageCanvas: new CanvasSource() }),
      layer({ visible: false, imageCanvas: new CanvasSource() }),
      layer({ imageCanvas: bottom }),
    ]);
    expect(calls).toEqual([
      [1, "source-over", bottom, 0, 0, 30, 40],
      [0.5, "multiply", top, 0, 0, 30, 40],
    ]);
    expect(ctx.rotate).toHaveBeenLastCalledWith(Math.PI / 2);
    expect(ctx.translate).toHaveBeenLastCalledWith(30, 0);
    expect(ctx.scale).toHaveBeenLastCalledWith(-1, 1);
  });
});
