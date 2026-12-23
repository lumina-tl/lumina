import { describe, expect, it, vi } from "vitest";
import { defaultTypography, type Page, type PageLayer } from "../renderer/types";
vi.stubGlobal("document", { createElement: () => ({ getContext: () => ({ measureText: (text: string) => ({ width: text.length * 8 }) }) }) });
const { reflowVerticalLayerBbox } = await import("../renderer/lib/canvas/tools/text/vertical-reflow");

function makeLayer(bbox: PageLayer["bbox"], translation = "A translated sentence with several words"): PageLayer {
  return { id: "text", type: "text-dialogue", bbox, translation, source: "", typography: defaultTypography(), visible: true, opacity: 1 };
}

function makePage(layer: PageLayer, others: PageLayer[] = []): Page {
  return { naturalWidth: 1020, naturalHeight: 1254, layers: [layer, ...others] } as Page;
}

describe("vertical text reflow", () => {
  it("keeps edge text centered without forcing a 2.5x width", () => {
    const layer = makeLayer({ x: 867, y: 96, w: 128, h: 297 });
    expect(reflowVerticalLayerBbox(layer, makePage(layer))).toBe(true);
    expect(layer.bbox.x + layer.bbox.w / 2).toBe(931);
    expect(layer.bbox.x + layer.bbox.w).toBeLessThanOrEqual(1012);
    expect(layer.bbox.w).toBe(162);
  });

  it("expands centered text without forcing the old minimum", () => {
    const layer = makeLayer({ x: 400, y: 100, w: 128, h: 297 });
    reflowVerticalLayerBbox(layer, makePage(layer));
    expect(layer.bbox.w).toBe(214);
    expect(layer.bbox.x + layer.bbox.w / 2).toBe(464);
  });

  it("shrinks around the original center when a neighbor limits space", () => {
    const layer = makeLayer({ x: 400, y: 100, w: 100, h: 200 });
    const neighbor = makeLayer({ x: 510, y: 100, w: 100, h: 200 });
    neighbor.id = "neighbor";
    reflowVerticalLayerBbox(layer, makePage(layer, [neighbor]));
    expect(layer.bbox.x + layer.bbox.w / 2).toBe(450);
    expect(layer.bbox.x + layer.bbox.w).toBeLessThanOrEqual(502);
  });

  it("does not reflow horizontal boxes", () => {
    const layer = makeLayer({ x: 100, y: 100, w: 200, h: 80 });
    expect(reflowVerticalLayerBbox(layer, makePage(layer))).toBe(false);
    expect(layer.bbox).toEqual({ x: 100, y: 100, w: 200, h: 80 });
  });
});
