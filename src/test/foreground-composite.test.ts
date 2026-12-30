import { afterEach, describe, expect, it, vi } from "vitest";
import type { PageLayer } from "../renderer/types";
import { drawForegroundImages } from "../renderer/lib/canvas/tools/select/actions/foreground-composite";
import { warpPerspective } from "../renderer/lib/canvas/tools/text/perspective";

vi.mock("../renderer/lib/canvas/tools/text/perspective", () => ({ warpPerspective: vi.fn() }));

class CanvasSource {}
class ImageSource {}

afterEach(() => vi.unstubAllGlobals());

describe("foreground image composite", () => {
  it("limits a large perspective source without changing its displayed bounds", () => {
    vi.stubGlobal("HTMLCanvasElement", CanvasSource);
    vi.stubGlobal("HTMLImageElement", ImageSource);
    const localCtx = { scale: vi.fn(), translate: vi.fn(), drawImage: vi.fn() };
    const local = { width: 0, height: 0, getContext: () => localCtx };
    vi.stubGlobal("document", { createElement: () => local });
    const warped = { canvas: new CanvasSource(), x: 0, y: 0, bounds: [{ x: 0, y: 0 }, { x: 8000, y: 0 }, { x: 8000, y: 4000 }, { x: 0, y: 4000 }] };
    vi.mocked(warpPerspective).mockReturnValueOnce(warped as never);
    const ctx = { save: vi.fn(), restore: vi.fn(), translate: vi.fn(), rotate: vi.fn(), scale: vi.fn(), drawImage: vi.fn() } as unknown as CanvasRenderingContext2D;
    const layer = { type: "image", visible: true, imageCanvas: new CanvasSource(), bbox: { x: 0, y: 0, w: 8000, h: 4000 }, perspective: [[0, 0], [1, 0], [1, 1], [0, 1]] } as unknown as PageLayer;
    drawForegroundImages(ctx, [layer]);
    expect([local.width, local.height]).toEqual([4096, 2048]);
    expect(localCtx.scale).toHaveBeenCalledWith(4096 / 8000, 2048 / 4000);
    expect(ctx.drawImage).toHaveBeenCalledWith(warped.canvas, 0, 0, 8000, 4000);
  });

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
