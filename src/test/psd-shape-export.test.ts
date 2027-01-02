import { beforeEach, describe, expect, it, vi } from "vitest";
import { initializeCanvas, readPsd, writePsd } from "ag-psd";
import { defaultTypography, type Page } from "../renderer/types";

vi.mock("../renderer/lib/canvas/tools/paint/shared", () => ({
  ensureCleanupCanvas: () => null,
}));
vi.mock("../renderer/lib/export/render", () => ({
  ensureMaskImages: vi.fn(),
  ensureLayerImages: vi.fn(),
  ensureCleanupForExport: vi.fn(),
}));
vi.mock("../renderer/lib/project/page-images", () => ({
  ensurePageImage: vi.fn(),
}));
vi.mock("../renderer/lib/export/psd/text-map", () => ({
  mapLayerToPsdText: vi.fn(),
}));
vi.mock("../renderer/lib/export/psd/text-render", () => ({
  renderTextLayerImageData: vi.fn(),
}));

const { buildPsdPageDocument, buildPsdDocument } = await import("../renderer/lib/export/psd/build");
const { exportBounds } = await import("../renderer/lib/export/state");

interface RecordedCtx {
  transforms: Array<{ op: "translate"; x: number; y: number } | { op: "rotate"; rad: number }>;
  fillCalls: number;
  strokeCalls: number;
}

const recordedContexts: RecordedCtx[] = [];

beforeEach(() => {
  recordedContexts.length = 0;
  vi.stubGlobal(
    "Path2D",
    class FakePath2D {
      constructor(public d: string) {}
    },
  );
  vi.stubGlobal("document", {
    createElement: () => {
      const rec: RecordedCtx = { transforms: [], fillCalls: 0, strokeCalls: 0 };
      recordedContexts.push(rec);
      return {
        width: 0,
        height: 0,
        getContext: () => ({
          fillStyle: "",
          strokeStyle: "",
          lineWidth: 1,
          lineJoin: "round",
          lineCap: "round",
          drawImage: vi.fn(),
          setLineDash: vi.fn(),
          translate(x: number, y: number) {
            rec.transforms.push({ op: "translate", x, y });
          },
          rotate(rad: number) {
            rec.transforms.push({ op: "rotate", rad });
          },
          fill() {
            rec.fillCalls++;
          },
          stroke() {
            rec.strokeCalls++;
          },
          getImageData(_x: number, _y: number, w: number, h: number) {
            return { data: new Uint8ClampedArray(w * h * 4) };
          },
        }),
      };
    },
  });
});

function makePageWithShape(rotation: number): Page {
  return {
    filePath: "/tmp/page.png",
    fileName: "page.png",
    image: {} as HTMLImageElement,
    naturalWidth: 400,
    naturalHeight: 400,
    textDetections: [],
    layers: [
      {
        id: "shape-1",
        name: "Callout",
        type: "shape",
        bbox: { x: 100, y: 120, w: 50, h: 40, rotation },
        pathNodes: [
          { x: 100, y: 120 },
          { x: 150, y: 120 },
          { x: 150, y: 160 },
          { x: 100, y: 160 },
        ],
        pathClosed: true,
        shapeStyle: {
          fill: "#ffffff",
          stroke: "#000000",
          strokeWidth: 20,
        },
        typography: { ...defaultTypography(), rotation },
        visible: true,
        opacity: 1,
      },
    ],
    inpaintMasks: [],
    cleanupMask: null,
    backgroundVisible: true,
    _selectedTextIdx: null,
    _selectedLayerId: null,
    _expandedLayerId: null,
    _selectedMaskId: null,
  };
}

describe("PSD shape export", () => {
  it("uses crop dimensions and offsets without changing page geometry", async () => {
    const page = Object.assign(makePageWithShape(0), { crop: { x: 50, y: 60, w: 200, h: 180 } });
    const psd = await buildPsdPageDocument(page);
    expect(psd).toMatchObject({ width: 200, height: 180 });
    expect(psd.children?.find((layer) => layer.name === "Callout")).toMatchObject({ left: 30, top: 40 });
    expect(page.layers[0].bbox).toMatchObject({ x: 100, y: 120 });
  });

  it("clips and rounds crop bounds to image pixels", () => {
    const page = Object.assign(makePageWithShape(0), { crop: { x: -2.5, y: 10.2, w: 20, h: 500 } });
    expect(exportBounds(page)).toEqual({ x: 0, y: 10, w: 18, h: 390 });
    expect(exportBounds(makePageWithShape(0))).toEqual({ x: 0, y: 0, w: 400, h: 400 });
  });

  it("sizes and positions cropped artboards independently", async () => {
    const first = Object.assign(makePageWithShape(0), { crop: { x: 50, y: 60, w: 200, h: 180 } });
    const second = Object.assign(makePageWithShape(0), { crop: { x: 10, y: 20, w: 100, h: 80 } });
    const psd = await buildPsdDocument([first, second]);
    expect(psd).toMatchObject({ width: 400, height: 180 });
    expect(psd.children?.[1]).toMatchObject({ left: 300, top: 0, right: 400, bottom: 80, mask: { left: 300, top: 0, right: 400, bottom: 80, defaultColor: 0, imageData: { width: 100, height: 80 } } });
    expect(psd.children?.[1].children?.find((layer) => layer.name === "Callout")).toMatchObject({ left: 370, top: 80 });
    initializeCanvas(
      () => { throw new Error("Unexpected canvas creation"); },
      (width, height) => ({ width, height, data: new Uint8ClampedArray(width * height * 4), colorSpace: "srgb" }) as ImageData,
    );
    const decoded = readPsd(writePsd(psd), { useImageData: true });
    expect(decoded.children?.[1].mask).toMatchObject({ left: 300, top: 0, right: 400, bottom: 80, defaultColor: 0 });
    expect(decoded.children?.[1].mask?.imageData?.data[0]).toBe(255);
  });

  it.each([
    { x: NaN, y: 0, w: 10, h: 10 },
    { x: 0, y: 0, w: 0, h: 10 },
    { x: -20, y: 0, w: 10, h: 10 },
  ])("rejects invalid crop before building PSD: %o", async (crop) => {
    const page = Object.assign(makePageWithShape(0), { crop });
    await expect(buildPsdDocument([page])).rejects.toThrow("Invalid page crop");
    expect(recordedContexts).toHaveLength(0);
  });

  it("rejects invalid raster crop before creating an offscreen stage", async () => {
    const { renderPageToCanvas } = await vi.importActual<typeof import("../renderer/lib/export/render")>("../renderer/lib/export/render");
    recordedContexts.length = 0;
    const page = Object.assign(makePageWithShape(0), { crop: { x: 500, y: 0, w: 10, h: 10 } });
    await expect(renderPageToCanvas(page)).rejects.toThrow("Invalid page crop");
    expect(recordedContexts).toHaveLength(0);
  });

  it("rejects empty crop bounds", async () => {
    const page = Object.assign(makePageWithShape(0), { crop: { x: 500, y: 0, w: 10, h: 10 } });
    await expect(buildPsdPageDocument(page)).rejects.toThrow("Invalid page crop");
  });
  it("does not double-translate stroked shapes past the rotated layer padding", async () => {
    const psd = await buildPsdPageDocument(makePageWithShape(0));
    const shapeLayer = psd.children?.find((l) => l.name === "Callout");

    expect(shapeLayer).toMatchObject({
      left: 80,
      top: 100,
      right: 170,
      bottom: 180,
    });
    const shapeCtx = recordedContexts.find((ctx) => ctx.strokeCalls > 0)!;
    expect(shapeCtx.fillCalls).toBe(1);
    expect(shapeCtx.strokeCalls).toBe(1);
    const totalDx = shapeCtx.transforms
      .filter((t): t is { op: "translate"; x: number; y: number } => t.op === "translate")
      .reduce((sum, t) => sum + t.x, 0);
    const totalDy = shapeCtx.transforms
      .filter((t): t is { op: "translate"; x: number; y: number } => t.op === "translate")
      .reduce((sum, t) => sum + t.y, 0);
    // Layer starts at (80, 100) and bbox starts at (100, 120), so local (0,0) must land at (+20, +20).
    expect(totalDx).toBe(20);
    expect(totalDy).toBe(20);
  });

  it("applies no extra translation after rotation for rotated stroked shapes", async () => {
    await buildPsdPageDocument(makePageWithShape(90));
    const shapeCtx = recordedContexts.find((ctx) => ctx.strokeCalls > 0)!;
    const rotateIndex = shapeCtx.transforms.findIndex((t) => t.op === "rotate");
    expect(rotateIndex).toBeGreaterThanOrEqual(0);
    expect(shapeCtx.transforms.slice(rotateIndex + 1)).toEqual([]);
  });
});
