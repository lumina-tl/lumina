import { describe, expect, it, vi } from "vitest";
import { defaultTypography, type Page, type PageLayer } from "../renderer/types";

vi.mock("../renderer/lib/i18n", () => ({ t: (key: string) => key }));
vi.mock("../renderer/lib/canvas/index", () => ({ canvas: {} }));
vi.mock("../renderer/lib/state", () => ({ state: {} }));
vi.mock("../renderer/lib/pipeline/translate", () => ({ translate: {} }));
vi.mock("../renderer/lib/history", () => ({ history: {} }));
vi.mock("../renderer/lib/project/dirty", () => ({ markDirty: vi.fn() }));
vi.mock("../renderer/lib/ui", () => ({ ui: {} }));
vi.mock("../renderer/lib/ui/context-menu", () => ({ contextMenu: {} }));
vi.mock("../renderer/lib/sidebar/index", () => ({ sidebar: {} }));

import { createLayerSelectionScroller, layerListHTML, renderLayerThumbnails } from "../renderer/lib/sidebar/layer-list";
import { defaultImageAdjustments } from "../renderer/lib/canvas/image-adjustments";

function layer(id: string, type: PageLayer["type"]): PageLayer {
  return { id, type, bbox: { x: 0, y: 0, w: 100, h: 50 }, typography: defaultTypography(), visible: true, opacity: 1 };
}

function makeSlot(id?: string) {
  const added = vi.fn();
  return { dataset: { thumbnail: id ? "layer" : "background" }, closest: () => id ? { dataset: { layerId: id } } : null, querySelector: () => null, appendChild: vi.fn(), classList: { add: added, remove: vi.fn() }, added };
}

describe("canvas selection scrolling", () => {
  it("scrolls minimally to active selection and preserves manual scroll on rerender", () => {
    const scroll = createLayerSelectionScroller();
    const row = { dataset: { layerId: "b" }, getBoundingClientRect: () => ({ top: 130, bottom: 150 }) };
    const list = { scrollTop: 40, clientTop: 0, clientHeight: 100, getBoundingClientRect: () => ({ top: 0 }), querySelectorAll: () => [row] } as unknown as HTMLElement;
    const page = { _selectedLayerId: "b", _selectedLayerIds: ["a", "b"] } as Page;
    scroll(list, page, "layers");
    expect(list.scrollTop).toBe(90);
    list.scrollTop = 12;
    scroll(list, page, "layers");
    expect(list.scrollTop).toBe(12);
    page._selectedLayerIds = ["b"];
    row.getBoundingClientRect = () => ({ top: -10, bottom: 10 });
    scroll(list, page, "layers");
    expect(list.scrollTop).toBe(2);
  });

  it("does not scroll for masks or sidebar selection, including later renders", () => {
    const scroll = createLayerSelectionScroller();
    const list = { scrollTop: 25, querySelectorAll: vi.fn() } as unknown as HTMLElement;
    const page = { _selectedLayerId: "a", _selectedLayerIds: ["a"] } as Page;
    scroll(list, page, "masks");
    scroll(list, page, "layers");
    page._selectedLayerId = "b";
    page._selectedLayerIds = ["b"];
    page._selectedFromSidebar = true;
    scroll(list, page, "layers");
    expect(list.scrollTop).toBe(25);
    expect(list.querySelectorAll).not.toHaveBeenCalled();
  });

  it("scrolls when origin changes from sidebar or detection to canvas with the same selection", () => {
    const scroll = createLayerSelectionScroller();
    const row = { dataset: { layerId: "a" }, getBoundingClientRect: () => ({ top: 120, bottom: 140 }) };
    const list = { scrollTop: 10, clientTop: 0, clientHeight: 100, getBoundingClientRect: () => ({ top: 0 }), querySelectorAll: vi.fn(() => [row]) } as unknown as HTMLElement;
    const page = { _selectedLayerId: "a", _selectedLayerIds: ["a"], _selectedFromSidebar: true } as Page;
    scroll(list, page, "layers");
    expect(list.scrollTop).toBe(10);
    page._selectedFromSidebar = false;
    scroll(list, page, "layers");
    expect(list.scrollTop).toBe(50);
    list.scrollTop = 10;
    scroll(list, page, "layers");
    expect(list.scrollTop).toBe(10);
    page._selectedFromDetection = true;
    page._selectedLayerId = "b";
    page._selectedLayerIds = ["b"];
    scroll(list, page, "layers");
    expect(list.scrollTop).toBe(10);
    page._selectedLayerId = "a";
    page._selectedLayerIds = ["a"];
    scroll(list, page, "layers");
    expect(list.scrollTop).toBe(10);
    page._selectedFromDetection = false;
    scroll(list, page, "layers");
    expect(list.scrollTop).toBe(50);
  });
});

describe("layer thumbnails", () => {
  it("reserves previews for shapes, images and background, but not text", () => {
    const page = { layers: [layer("shape", "shape"), layer("image", "image"), layer("text", "text-free")], inpaintMasks: [], fileName: "page.png" } as unknown as Page;
    const html = layerListHTML(page);
    expect(html.match(/data-thumbnail="layer"/g)).toHaveLength(2);
    expect(html.match(/data-thumbnail="background"/g)).toHaveLength(1);
    expect(html).toContain('data-lucide="type"');
  });

  it("contains image and background content and leaves missing images as fallback", () => {
    const drawImage = vi.fn();
    const contexts: Array<{ canvas: { width: number; height: number }; drawImage: typeof drawImage }> = [];
    vi.stubGlobal("document", { createElement: () => {
      const canvas = { width: 0, height: 0, className: "", getContext: () => {
        const ctx = { canvas, drawImage };
        contexts.push(ctx);
        return ctx;
      } };
      return canvas;
    } });
    const image = layer("image", "image");
    image.imageCanvas = { width: 100, height: 50 } as HTMLCanvasElement;
    const missing = layer("missing", "image");
    missing.imageMissing = true;
    const page = { layers: [image, missing], image: { naturalWidth: 50, naturalHeight: 100 } } as unknown as Page;
    const slots = [makeSlot("image"), makeSlot("missing"), makeSlot()];
    renderLayerThumbnails({ querySelectorAll: () => slots } as unknown as HTMLElement, page);
    expect(drawImage).toHaveBeenNthCalledWith(1, image.imageCanvas, 0, 16, 64, 32);
    expect(drawImage).toHaveBeenNthCalledWith(2, page.image, 16, 0, 32, 64);
    expect(slots[0].added).toHaveBeenCalledWith("has-preview");
    expect(slots[1].added).not.toHaveBeenCalled();
    expect(slots[2].added).toHaveBeenCalledWith("has-preview");
  });

  it("adjusts a scaled thumbnail, applies flips, and skips other layers", () => {
    const drawImage = vi.fn();
    const translate = vi.fn();
    const scale = vi.fn();
    const pixels = { data: new Uint8ClampedArray([100, 100, 100, 255]) };
    const getImageData = vi.fn(() => pixels);
    const putImageData = vi.fn();
    vi.stubGlobal("document", { createElement: () => {
      const canvas = { width: 0, height: 0, className: "", getContext: () => ({ canvas, drawImage, translate, scale, getImageData, putImageData }) };
      return canvas;
    } });
    const image = layer("image", "image");
    image.imageCanvas = { width: 4000, height: 2000 } as HTMLCanvasElement;
    image.imageFlipX = true;
    image.imageFlipY = true;
    image.imageAdjustments = defaultImageAdjustments();
    image.imageAdjustments.basic.brightness = 10;
    const other = layer("other", "image");
    other.imageCanvas = image.imageCanvas;
    const slots = [makeSlot("image"), makeSlot("other"), makeSlot()];
    renderLayerThumbnails({ querySelectorAll: () => slots } as unknown as HTMLElement, { layers: [image, other] } as Page, "image");
    expect(drawImage).toHaveBeenCalledOnce();
    expect(drawImage).toHaveBeenCalledWith(image.imageCanvas, 0, 16, 64, 32);
    expect(translate).toHaveBeenCalledWith(64, 64);
    expect(scale).toHaveBeenCalledWith(-1, -1);
    expect(getImageData).toHaveBeenCalledWith(0, 0, 64, 64);
    expect(Array.from(pixels.data)).toEqual([126, 126, 126, 255]);
    expect(putImageData).toHaveBeenCalledOnce();
    expect(slots[1].added).not.toHaveBeenCalled();
    expect(slots[2].added).not.toHaveBeenCalled();
  });

  it("draws shape geometry and falls back when path rendering fails", () => {
    const fill = vi.fn();
    vi.stubGlobal("Path2D", class {});
    vi.stubGlobal("document", { createElement: () => ({ width: 0, height: 0, getContext: () => ({ translate: vi.fn(), scale: vi.fn(), fill }) }) });
    const shape = layer("shape", "shape");
    shape.pathNodes = [{ x: 0, y: 0 }, { x: 100, y: 50 }];
    shape.shapeStyle = { fill: "#ff0000", stroke: "", strokeWidth: 0 };
    const slot = makeSlot("shape");
    renderLayerThumbnails({ querySelectorAll: () => [slot] } as unknown as HTMLElement, { layers: [shape] } as Page);
    expect(fill).toHaveBeenCalledOnce();
    expect(slot.added).toHaveBeenCalledWith("has-preview");
    vi.stubGlobal("Path2D", class { constructor() { throw new Error("invalid"); } });
    const fallback = makeSlot("shape");
    renderLayerThumbnails({ querySelectorAll: () => [fallback] } as unknown as HTMLElement, { layers: [shape] } as Page);
    expect(fallback.added).not.toHaveBeenCalled();
  });
});
