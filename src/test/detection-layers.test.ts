import { beforeEach, describe, expect, it, vi } from "vitest";
import { defaultTypography, type Page, type PageLayer, type TextDetection } from "../renderer/types";

const mockCanvas = {
  TEXT_COLOR: "#00ff88",
  _clearGroups: vi.fn(),
  _updateStatus: vi.fn(),
  render: vi.fn(),
  getLayer: () => null,
  getStage: () => null,
  getScaleRatio: () => 1,
  getOffset: () => ({ x: 0, y: 0 }),
  moveLayerTo: (() => {}) as (id: string, insertAt: number) => void,
  selectLayer: (() => {}) as (id: string | null, opts?: { origin?: "canvas" | "sidebar" }) => void,
};

const mockHistory = { snapshot: vi.fn(), snapshotPage: vi.fn() };
const mockSidebar = { render: vi.fn() };
const mockState = {
  isRunning: false,
  _modelLoaded: true,
  showDetBoxes: true,
  pages: [] as Page[],
  activePageIdx: 0 as number | null,
  getActivePage: (): Page | null =>
    mockState.activePageIdx === null ? null : (mockState.pages[mockState.activePageIdx] ?? null),
};

vi.mock("konva", () => ({ default: {} }));
vi.mock("../renderer/lib/state", () => ({ state: mockState }));
vi.mock("../renderer/lib/canvas/index", () => ({ canvas: mockCanvas }));
vi.mock("../renderer/lib/canvas/render", () => ({
  TEXT_COLOR: "#00ff88",
  invalidateComposite: vi.fn(),
}));
vi.mock("../renderer/lib/sidebar", () => ({ sidebar: mockSidebar }));
vi.mock("../renderer/lib/history", () => ({ history: mockHistory }));
vi.mock("../renderer/lib/i18n", () => ({ t: (key: string) => key }));
vi.mock("../renderer/lib/ui", () => ({
  ui: { toast: vi.fn(() => "toast-id"), dismissToast: vi.fn() },
}));
vi.mock("../renderer/lib/ui/tools", () => ({ tools: { setActive: vi.fn() } }));
vi.mock("../renderer/lib/models", () => ({ models: { selectedModel: () => "rtdetr" } }));
vi.mock("../renderer/lib/logger", () => ({ log: { debug: vi.fn(), error: vi.fn() } }));
vi.mock("../renderer/lib/canvas/detection/group-registry", () => ({
  groupRegistry: {
    clear: vi.fn(),
    textGroups: () => [],
    clearTextTransformers: vi.fn(),
    addTextTransformer: vi.fn(),
    textTransformer: () => null,
  },
}));
vi.mock("../renderer/lib/canvas/detection/groups", () => ({
  detBoxRect: () => null,
  layoutDetGroup: vi.fn(),
}));
vi.mock("../renderer/lib/canvas/tools/text/transformer", () => ({
  syncTransformerSelection: vi.fn(),
}));
vi.mock("../renderer/lib/canvas/tools/text/format-bar", () => ({
  syncFormatBarFromSelection: vi.fn(),
}));
vi.mock("../renderer/lib/canvas/tools/text/vertical-reflow", () => ({
  reflowVerticalLayerBbox: vi.fn(),
}));
vi.mock("../renderer/lib/canvas/tools/pen/direct-select", () => ({
  getEditingShapeId: () => null,
  isEditingShapePath: () => false,
  stopShapePathEdit: vi.fn(),
}));

const { detection } = await import("../renderer/lib/pipeline/detection");
await import("../renderer/lib/canvas/layers/layers");

function makeDialogueLayer(id: string, detectionId: string, overrides: Partial<PageLayer> = {}): PageLayer {
  return {
    id,
    detectionId,
    type: "text-dialogue",
    bbox: { x: 10, y: 10, w: 50, h: 30 },
    source: "",
    translation: "",
    typography: defaultTypography(),
    visible: true,
    opacity: 1,
    ...overrides,
  };
}

function makeDetection(id: string, x: number, y: number): TextDetection {
  return {
    id,
    bbox: { x, y, w: 40, h: 20 },
    type: "text_bubble",
    confidence: 0.9,
    status: "auto",
  };
}

function makePage(layers: PageLayer[], textDetections: TextDetection[]): Page {
  return {
    filePath: "/tmp/page.png",
    fileName: "page.png",
    image: null,
    naturalWidth: 800,
    naturalHeight: 1200,
    textDetections,
    layers,
    inpaintMasks: [],
    cleanupMask: null,
    backgroundVisible: true,
    _selectedTextIdx: null,
    _selectedLayerId: null,
    _expandedLayerId: null,
    _selectedMaskId: null,
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  mockState.isRunning = false;
  mockState.pages = [];
  mockState.activePageIdx = 0;
  vi.stubGlobal("document", { getElementById: () => null });
});

describe("mask selection from layer selection", () => {
  it("selects newest related mask and clears for free text without render changing manual choice", () => {
    const page = makePage([makeDialogueLayer("dialogue", "a"), { ...makeDialogueLayer("free", ""), type: "text-free" }], [makeDetection("a", 10, 10)]);
    page.inpaintMasks = [
      { id: "old", bbox: page.textDetections[0].bbox, imagePath: "", visible: true, opacity: 1, detectionIds: ["a"] },
      { id: "new", bbox: page.textDetections[0].bbox, imagePath: "", visible: true, opacity: 1, detectionIds: ["a", "b"] },
    ];
    mockState.pages = [page];
    mockCanvas.selectLayer("dialogue");
    expect(page._selectedMaskId).toBe("new");
    page._selectedMaskId = "old";
    mockSidebar.render();
    expect(page._selectedMaskId).toBe("old");
    mockCanvas.selectLayer("free", { origin: "sidebar" });
    expect(page._selectedMaskId).toBe("old");
    mockCanvas.selectLayer("dialogue", { origin: "sidebar" });
    expect(page._selectedMaskId).toBe("old");
    mockCanvas.selectLayer("free");
    expect(page._selectedMaskId).toBeNull();
  });
});

describe("re-running detection", () => {
  it("records the originating page when the active page changes during detection", async () => {
    const first = makePage([], []);
    const second = makePage([], []);
    mockState.pages = [first, second];
    let resolve!: (result: unknown) => void;
    vi.stubGlobal("window", { lumina: { apiPost: () => new Promise((done) => { resolve = done; }) } });
    const running = detection.run();
    mockState.activePageIdx = 1;
    resolve({ textDetections: [], maskPath: null });
    await running;
    expect(mockHistory.snapshotPage).toHaveBeenCalledWith(first);
    expect(mockCanvas.render).not.toHaveBeenCalled();
  });

  it("rebuilds dialogue layers from fresh detections instead of reusing stale layers", async () => {
    const staleDialogue = makeDialogueLayer("layer-dialogue-text-0", "text-0", {
      bbox: { x: 10, y: 10, w: 40, h: 20 },
      source: "古いテキスト",
      translation: "Stale translation",
      typography: { ...defaultTypography(), color: "#ff0000" },
    });
    const freeLayer: PageLayer = {
      id: "layer-free-1",
      type: "text-free",
      bbox: { x: 50, y: 50, w: 100, h: 40 },
      source: "",
      translation: "Keep me",
      typography: defaultTypography(),
      visible: true,
      opacity: 1,
    };
    const page = makePage([staleDialogue, freeLayer], [makeDetection("text-0", 10, 10)]);
    mockState.pages = [page];

    vi.stubGlobal("window", {
      lumina: {
        apiPost: vi.fn().mockResolvedValue({
          textDetections: [
            {
              bbox: { x: 300, y: 400, w: 120, h: 80 },
              type: "text_bubble",
              confidence: 0.95,
              textColor: "#0000ff",
              textAngle: 5,
            },
          ],
          maskPath: null,
        }),
      },
    });

    await detection.run();

    const dialogueLayers = page.layers.filter((l) => l.type === "text-dialogue");
    expect(dialogueLayers).toHaveLength(1);
    expect(dialogueLayers[0].bbox).toEqual({ x: 300, y: 400, w: 120, h: 80 });
    expect(dialogueLayers[0].source).toBe("");
    expect(dialogueLayers[0].translation).toBe("");
    expect(dialogueLayers[0].typography.color).toBe("#0000ff");
    expect(dialogueLayers[0].typography.rotation).toBe(5);
    expect(page.layers.find((l) => l.id === "layer-free-1")?.translation).toBe("Keep me");
  });
});

it("preserves existing detections and dialogue outside a cropped detection run", async () => {
  const outside = makeDetection("text-0", 10, 10);
  const inside = makeDetection("text-1", 200, 200);
  const preserved = makeDialogueLayer("outside-layer", outside.id, { source: "keep" });
  const page = makePage([preserved, makeDialogueLayer("inside-layer", inside.id)], [outside, inside]);
  page.crop = { x: 100, y: 100, w: 300, h: 300 };
  mockState.pages = [page];
  const apiPost = vi.fn().mockResolvedValue({ textDetections: [{ bbox: { x: 230, y: 240, w: 20, h: 20 }, type: "text_bubble" }] });
  vi.stubGlobal("window", { lumina: { apiPost } });
  await detection.run();
  expect(apiPost.mock.calls[0][1].crop).toEqual(page.crop);
  expect(page.textDetections).toContain(outside);
  expect(page.layers).toContain(preserved);
  expect(new Set(page.textDetections.map((d) => d.id)).size).toBe(2);
  expect(page.layers.find((l) => l.id === "inside-layer")).toBeUndefined();
});

describe("reordering dialogue layers", () => {
  it("moves a dialogue layer to the last slot in a two-layer list", () => {
    const d0 = makeDetection("text-0", 100, 10);
    const d1 = makeDetection("text-1", 10, 200);
    const l0 = makeDialogueLayer("layer-dialogue-text-0", "text-0");
    const l1 = makeDialogueLayer("layer-dialogue-text-1", "text-1");
    const page = makePage([l0, l1], [d0, d1]);
    page._selectedLayerId = l0.id;
    page._selectedTextIdx = 0;
    mockState.pages = [page];

    mockCanvas.moveLayerTo(l0.id, 2);

    expect(page.textDetections.map((d) => d.id)).toEqual(["text-1", "text-0"]);
    expect(page.layers.map((l) => l.id)).toEqual([l1.id, l0.id]);
    expect(page._selectedTextIdx).toBe(1);
  });

  it("moves dialogue layers to the end, down from second-to-last, and up to the top", () => {
    const d0 = makeDetection("text-0", 10, 10);
    const d1 = makeDetection("text-1", 10, 100);
    const d2 = makeDetection("text-2", 10, 200);
    const l0 = makeDialogueLayer("layer-dialogue-text-0", "text-0");
    const l1 = makeDialogueLayer("layer-dialogue-text-1", "text-1");
    const l2 = makeDialogueLayer("layer-dialogue-text-2", "text-2");
    const freeLayer: PageLayer = {
      id: "layer-free-1",
      type: "text-free",
      bbox: { x: 0, y: 0, w: 50, h: 20 },
      typography: defaultTypography(),
      visible: true,
      opacity: 1,
    };
    const page = makePage([l0, l1, l2, freeLayer], [d0, d1, d2]);
    mockState.pages = [page];

    mockCanvas.moveLayerTo(l0.id, 3);
    expect(page.textDetections.map((d) => d.id)).toEqual(["text-1", "text-2", "text-0"]);
    expect(page.layers.map((l) => l.id)).toEqual([l1.id, l2.id, l0.id, freeLayer.id]);

    mockCanvas.moveLayerTo(l2.id, 3);
    expect(page.textDetections.map((d) => d.id)).toEqual(["text-1", "text-0", "text-2"]);
    expect(page.layers.map((l) => l.id)).toEqual([l1.id, l0.id, l2.id, freeLayer.id]);

    mockCanvas.moveLayerTo(l2.id, 0);
    expect(page.textDetections.map((d) => d.id)).toEqual(["text-2", "text-1", "text-0"]);
    expect(page.layers.map((l) => l.id)).toEqual([l2.id, l1.id, l0.id, freeLayer.id]);
  });

  it("moves dialogue layers to the end when no non-dialogue layers follow", () => {
    const d0 = makeDetection("text-0", 10, 10);
    const d1 = makeDetection("text-1", 10, 100);
    const d2 = makeDetection("text-2", 10, 200);
    const l0 = makeDialogueLayer("layer-dialogue-text-0", "text-0");
    const l1 = makeDialogueLayer("layer-dialogue-text-1", "text-1");
    const l2 = makeDialogueLayer("layer-dialogue-text-2", "text-2");
    const page = makePage([l0, l1, l2], [d0, d1, d2]);
    mockState.pages = [page];

    mockCanvas.moveLayerTo(l0.id, 3);
    expect(page.textDetections.map((d) => d.id)).toEqual(["text-1", "text-2", "text-0"]);
    expect(page.layers.map((l) => l.id)).toEqual([l1.id, l2.id, l0.id]);
  });

  it("treats dropping a dialogue layer on its current slot as a no-op", () => {
    const d0 = makeDetection("text-0", 10, 10);
    const d1 = makeDetection("text-1", 10, 100);
    const l0 = makeDialogueLayer("layer-dialogue-text-0", "text-0");
    const l1 = makeDialogueLayer("layer-dialogue-text-1", "text-1");
    const page = makePage([l0, l1], [d0, d1]);
    mockState.pages = [page];

    mockCanvas.moveLayerTo(l0.id, 0);
    mockCanvas.moveLayerTo(l0.id, 1);

    expect(page.textDetections.map((d) => d.id)).toEqual(["text-0", "text-1"]);
    expect(mockHistory.snapshot).not.toHaveBeenCalled();
  });
});
