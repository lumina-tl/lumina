import { describe, expect, it } from "vitest";
import { collectCandidates, findSnap, type Rect } from "../renderer/lib/canvas/smart-guides";
import { defaultTypography, type Page } from "../renderer/types";

const rect = (x: number, y: number, w: number, h: number): Rect => ({ x, y, w, h });

function makePage(overrides: Partial<Page> = {}): Page {
  return {
    filePath: "/tmp/page.png",
    fileName: "page.png",
    image: null,
    naturalWidth: 800,
    naturalHeight: 1200,
    textDetections: [],
    layers: [],
    inpaintMasks: [],
    cleanupMask: null,
    backgroundVisible: true,
    _selectedTextIdx: null,
    _selectedLayerId: null,
    _expandedLayerId: null,
    _selectedMaskId: null,
    ...overrides,
  };
}

describe("findSnap", () => {
  it("snaps aligned edges and centers", () => {
    expect(findSnap([rect(10, 10, 20, 20)], [rect(35, 10, 20, 20)], 6).dx).toBe(5);
    expect(findSnap([rect(10, 10, 20, 20)], [rect(15, 35, 20, 20)], 6).guideY).toBe(35);
  });
  it("snaps within threshold but not beyond", () => {
    expect(findSnap([rect(0, 0, 10, 10)], [rect(15, 0, 10, 10)], 6).dx).toBe(5);
    expect(findSnap([rect(0, 0, 10, 10)], [rect(17, 0, 10, 10)], 6).dx).toBe(0);
  });
  it("chooses closest candidate and returns no snap without candidates", () => {
    expect(findSnap([rect(0, 0, 10, 10)], [rect(16, 0, 1, 1), rect(13, 0, 1, 1)], 6).dx).toBe(3);
    expect(findSnap([rect(0, 0, 10, 10)], [], 6)).toEqual({ dx: 0, dy: 0, guideX: null, guideY: null, spanX: null, spanY: null });
  });
  it("uses combined bounds for multiple moving rects and snaps axes independently", () => {
    const result = findSnap([rect(0, 0, 10, 10), rect(30, 20, 10, 10)], [rect(43, 33, 10, 10)], 4);
    expect(result.dx).toBe(3);
    expect(result.dy).toBe(3);
    expect(result.spanX).toEqual({ y1: 0, y2: 43 });
    expect(result.spanY).toEqual({ x1: 0, x2: 53 });
  });
  it("uses moving bounds for full-page candidate spans", () => {
    const result = findSnap([rect(0, 20, 10, 10)], [{ ...rect(0, 0, 100, 100), fullPage: true }], 1);
    expect(result.guideX).toBe(0);
    expect(result.spanX).toEqual({ y1: 20, y2: 30 });
    expect(result.spanY).toBeNull();
  });
});

describe("collectCandidates", () => {
  it("excludes linked dialogue layer when dragging a detection and vice versa", () => {
    const page = makePage({
      showDetBoxes: true,
      textDetections: [
        { id: "text-0", bbox: rect(100, 100, 80, 40), confidence: 0.9, status: "auto", inpainted: true },
        { id: "text-1", bbox: rect(300, 200, 80, 40), confidence: 0.9, status: "auto", inpainted: true },
      ],
      layers: [
        {
          id: "layer-dialogue-text-0",
          detectionId: "text-0",
          type: "text-dialogue",
          bbox: rect(100, 100, 80, 40),
          source: "A",
          translation: "A",
          typography: defaultTypography(),
          visible: true,
          opacity: 1,
        },
        {
          id: "layer-dialogue-text-1",
          detectionId: "text-1",
          type: "text-dialogue",
          bbox: rect(300, 200, 80, 40),
          source: "B",
          translation: "B",
          typography: defaultTypography(),
          visible: true,
          opacity: 1,
        },
      ],
    });

    const whenDraggingDet0 = collectCandidates(page, { detectionIndices: new Set([0]) });
    expect(whenDraggingDet0.some((r) => !r.fullPage && r.x === 100 && r.y === 100)).toBe(false);
    expect(whenDraggingDet0.some((r) => !r.fullPage && r.x === 300 && r.y === 200)).toBe(true);

    const whenDraggingLayer0 = collectCandidates(page, { layerIds: new Set(["layer-dialogue-text-0"]) });
    expect(whenDraggingLayer0.some((r) => !r.fullPage && r.x === 100 && r.y === 100)).toBe(false);
    expect(whenDraggingLayer0.some((r) => !r.fullPage && r.x === 300 && r.y === 200)).toBe(true);
  });

  it("ignores unrendered dialogue layers and hidden detection overlays", () => {
    const page = makePage({
      showDetBoxes: false,
      textDetections: [
        { id: "text-0", bbox: rect(50, 50, 60, 30), confidence: 0.9, status: "auto", inpainted: false },
        { id: "text-1", bbox: rect(200, 200, 60, 30), confidence: 0.9, status: "auto", inpainted: true },
      ],
      layers: [
        {
          id: "layer-dialogue-text-0",
          detectionId: "text-0",
          type: "text-dialogue",
          bbox: rect(50, 50, 60, 30),
          source: "Not inpainted yet",
          translation: "",
          typography: defaultTypography(),
          visible: true,
          opacity: 1,
        },
        {
          id: "layer-dialogue-text-1",
          detectionId: "text-1",
          type: "text-dialogue",
          bbox: rect(200, 200, 60, 30),
          source: "",
          translation: "",
          typography: defaultTypography(),
          visible: true,
          opacity: 1,
        },
        {
          id: "layer-free-1",
          type: "text-free",
          bbox: rect(400, 400, 90, 40),
          source: "",
          translation: "Visible caption",
          typography: defaultTypography(),
          visible: true,
          opacity: 1,
        },
      ],
    });

    const candidates = collectCandidates(page);
    expect(candidates).toEqual([
      rect(400, 400, 90, 40),
      { x: 0, y: 0, w: 800, h: 1200, fullPage: true },
    ]);
  });
});
