import { beforeEach, describe, expect, it, vi } from "vitest";
import { defaultTypography, type Page } from "../renderer/types";

const mocks = vi.hoisted(() => ({
  page: null as Page | null,
  snapshot: vi.fn(),
  render: vi.fn(),
  clear: vi.fn(),
  apiPost: vi.fn(),
  writeTempPng: vi.fn(),
  ready: vi.fn(() => true),
}));
vi.mock("../renderer/lib/state", () => ({ state: { getActivePage: () => mocks.page, isRunning: false } }));
vi.mock("../renderer/lib/i18n", () => ({ t: (key: string) => key }));
vi.mock("../renderer/lib/ui", () => ({ ui: { toast: vi.fn(), dismissToast: vi.fn() } }));
vi.mock("../renderer/lib/history", () => ({ history: { snapshotPage: mocks.snapshot } }));
vi.mock("../renderer/lib/canvas/index", () => ({ canvas: { render: mocks.render } }));
vi.mock("../renderer/lib/canvas/render", () => ({ getPageRasterSource: () => null, invalidateComposite: vi.fn() }));
vi.mock("../renderer/lib/sidebar", () => ({ sidebar: { render: vi.fn() } }));
vi.mock("../renderer/lib/models", () => ({ models: { selectedModel: () => "model", ready: mocks.ready } }));
vi.mock("../renderer/lib/storage", () => ({ getItem: () => null }));
vi.mock("../renderer/lib/pipeline/translate", () => ({ translateSettings: {} }));
vi.mock("../renderer/lib/logger", () => ({ log: { error: vi.fn(), debug: vi.fn() } }));
vi.mock("../renderer/lib/canvas/tools/select/context-bar", () => ({ showContextBar: vi.fn(), hideContextBar: vi.fn() }));
vi.mock("../renderer/lib/canvas/tools/select/shared", () => ({
  clearSelections: mocks.clear, isHoleShape: () => false, selections: [],
  selectionAABB: vi.fn(), activeSelection: vi.fn(), imgToStage: vi.fn(),
}));
vi.mock("../renderer/lib/canvas/tools/select/render", () => ({ refreshOverlay: vi.fn() }));
vi.mock("../renderer/lib/ui/icons", () => ({ createIcons: vi.fn() }));

import { generate } from "../renderer/lib/pipeline/generative-fill";

class FakeCanvas {
  width = 0;
  height = 0;
  getContext() {
    return { drawImage: vi.fn(), save: vi.fn(), scale: vi.fn(), beginPath: vi.fn(), rect: vi.fn(), fill: vi.fn(), restore: vi.fn() };
  }
  toBlob(callback: (blob: Blob) => void) { callback(new Blob(["png"], { type: "image/png" })); }
}
class FakeImage {
  naturalWidth = 20;
  naturalHeight = 20;
  onload: (() => void) | null = null;
  onerror: (() => void) | null = null;
  set src(_value: string) { queueMicrotask(() => this.onload?.()); }
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.ready.mockReturnValue(true);
  vi.stubGlobal("HTMLCanvasElement", FakeCanvas);
  vi.stubGlobal("Image", FakeImage);
  vi.stubGlobal("document", { createElement: () => new FakeCanvas() });
  vi.stubGlobal("window", { lumina: { apiPost: mocks.apiPost, writeTempPng: mocks.writeTempPng } });
  mocks.page = {
    filePath: "page.png", fileName: "page.png", naturalWidth: 100, naturalHeight: 100,
    layers: [{ id: "existing", type: "image", bbox: { x: 0, y: 0, w: 10, h: 10 }, typography: defaultTypography(), visible: true, opacity: 1 }],
    inpaintMasks: [], _selectedMaskId: "old", _selectedLayerId: null, _selectedLayerIds: [],
  } as unknown as Page;
  mocks.apiPost.mockResolvedValue({ results: [{ bbox: { x: 10, y: 15, w: 20, h: 20 }, imagePath: "generated.png" }] });
  mocks.writeTempPng.mockResolvedValue({ path: "masked.png" });
});

describe("generative fill image layers", () => {
  it("adds a clipped image layer without modifying masks and snapshots the page", async () => {
    const page = mocks.page!;
    const result = await generate(page, [{ bbox: { x: 10, y: 15, w: 20, h: 20 }, shapes: [{ kind: "rect", x: 10, y: 15, w: 20, h: 20 }] }], "trees", true);
    expect(result).toBe(true);
    expect(page.inpaintMasks).toEqual([]);
    expect(page.layers).toHaveLength(2);
    expect(page.layers[0].id).toBe("existing");
    expect(page.layers[1]).toMatchObject({ type: "image", bbox: { x: 10, y: 15, w: 20, h: 20 }, imagePath: "masked.png", visible: true, opacity: 1, locked: true });
    expect(page.layers[1].imageCanvas).toBeInstanceOf(FakeCanvas);
    expect(page.layers[1].kind).toBe("generative-fill");
    expect(page._selectedLayerIds).toEqual([page.layers[1].id]);
    expect(page._selectedMaskId).toBeNull();
    expect(mocks.snapshot).toHaveBeenCalledWith(page);
    expect(mocks.clear).toHaveBeenCalledOnce();
  });

  it("places results below existing text, shapes, and prior fills", async () => {
    const page = mocks.page!;
    const existing = page.layers[0];
    page.layers = [
      { ...existing, id: "dialogue", type: "text-dialogue" },
      { ...existing, id: "shape", type: "shape" },
      { ...existing, id: "prior-fill", locked: true },
    ];
    await generate(page, [{ bbox: { x: 10, y: 15, w: 20, h: 20 }, shapes: [{ kind: "rect", x: 10, y: 15, w: 20, h: 20 }] }], "trees", true);
    expect(page.layers.map((layer) => layer.id)).toEqual(["dialogue", "shape", "prior-fill", expect.stringMatching(/^generative-fill-/)]);
    expect(page.layers[3].locked).toBe(true);
  });

  it("creates one layer per selection", async () => {
    const page = mocks.page!;
    mocks.apiPost.mockResolvedValue({ results: [
      { bbox: { x: 10, y: 15, w: 20, h: 20 }, imagePath: "first.png" },
      { bbox: { x: 40, y: 15, w: 20, h: 20 }, imagePath: "second.png" },
    ] });
    const result = await generate(page, [
      { bbox: { x: 10, y: 15, w: 20, h: 20 }, shapes: [{ kind: "rect", x: 10, y: 15, w: 20, h: 20 }] },
      { bbox: { x: 40, y: 15, w: 20, h: 20 }, shapes: [{ kind: "rect", x: 40, y: 15, w: 20, h: 20 }] },
    ], "trees", true);
    expect(result).toBe(true);
    expect(page.layers.map((layer) => layer.id === "existing" ? "existing" : layer.bbox.x)).toEqual(["existing", 10, 40]);
    expect(page.layers.slice(1).every((layer) => layer.locked)).toBe(true);
    expect(new Set(page.layers.slice(1).map((layer) => layer.id)).size).toBe(2);
    expect(page.inpaintMasks).toEqual([]);
  });

  it("replaces old generative-fill layer only after regeneration succeeds", async () => {
    const page = mocks.page!;
    page.inpaintMasks = [{ id: "old-fill", kind: "generative-fill", bbox: { x: 10, y: 15, w: 20, h: 20 }, imagePath: "old.png", visible: true, opacity: 1, selectionShapes: [{ kind: "rect", x: 10, y: 15, w: 20, h: 20 }] }];
    const { generativeFill } = await import("../renderer/lib/pipeline/generative-fill");
    mocks.apiPost.mockRejectedValueOnce(new Error("failed"));
    await generativeFill.regenerate("old-fill", "trees");
    expect(page.layers.map((layer) => layer.id)).not.toContain("old-fill");
    expect(page.inpaintMasks.map((mask) => mask.id)).toContain("old-fill");
    mocks.apiPost.mockResolvedValueOnce({ results: [{ bbox: { x: 10, y: 15, w: 20, h: 20 }, imagePath: "generated.png" }] });
    await generativeFill.regenerate("old-fill", "trees");
    expect(page.layers).toHaveLength(1);
    expect(page.inpaintMasks).toHaveLength(1);
    expect(page.layers[0].id).toBe("existing");
    expect(page.inpaintMasks[0].id).not.toBe("old-fill");
    expect(page.layers.some((layer) => layer.id === page.inpaintMasks[0].id)).toBe(false);
  });

  it("replaces image-layer source without adding a mask", async () => {
    const page = mocks.page!;
    const oldLayer = { ...page.layers[0], id: "old-layer", kind: "generative-fill" as const, selectionShapes: [{ kind: "rect" as const, x: 10, y: 15, w: 20, h: 20 }] };
    page.layers = [{ ...oldLayer }];
    const { generativeFill } = await import("../renderer/lib/pipeline/generative-fill");
    await generativeFill.regenerate("old-layer", "trees");
    expect(page.layers).toHaveLength(1);
    expect(page.layers[0].id).not.toBe("old-layer");
    expect(page.inpaintMasks).toHaveLength(0);
  });

  it("rejects local generation until selected model is ready", async () => {
    const page = mocks.page!;
    mocks.ready.mockReturnValue(false);
    const result = await generate(page, [{ bbox: { x: 10, y: 15, w: 20, h: 20 }, shapes: [{ kind: "rect", x: 10, y: 15, w: 20, h: 20 }] }], "trees", true);
    expect(result).toBe(false);
    expect(mocks.apiPost).not.toHaveBeenCalled();
    expect(page.layers).toHaveLength(1);
  });

  it("leaves layers and selections unchanged when generation fails", async () => {
    const page = mocks.page!;
    mocks.apiPost.mockRejectedValue(new Error("failed"));
    const result = await generate(page, [{ bbox: { x: 10, y: 15, w: 20, h: 20 }, shapes: [{ kind: "rect", x: 10, y: 15, w: 20, h: 20 }] }], "trees", true);
    expect(result).toBe(false);
    expect(page.layers).toHaveLength(1);
    expect(page._selectedMaskId).toBe("old");
    expect(mocks.snapshot).not.toHaveBeenCalled();
    expect(mocks.clear).not.toHaveBeenCalled();
  });
});
