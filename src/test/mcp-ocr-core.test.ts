import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Page } from "../renderer/types";


const stream = vi.fn();
vi.mock("../renderer/lib/models", () => ({ models: { selectedModel: () => "manga_ocr" } }));
vi.mock("../renderer/lib/canvas/detection/selection", () => ({ ensureDialogueLayerForTextIdx: vi.fn(), alignDialogueLayerToDet: vi.fn() }));

beforeEach(() => {
  stream.mockReset();
  vi.stubGlobal("window", { lumina: { apiPostStream: stream } });
  vi.stubGlobal("document", { createElement: () => ({ getContext: () => ({ measureText: () => ({ width: 1 }) }) }) });
});

describe("OCR core", () => {
  it("forwards stream progress", async () => {
    stream.mockImplementation(async (_path, _body, progress) => { progress({ current: 2, total: 3 }); return { results: [{ index: 0, text: "new" }] }; });
    const progress = vi.fn();
    const page = { filePath: "page.png", textDetections: [{ id: "r1", bbox: {}, text: "old" }], layers: [] } as unknown as Page;
    const { ocrPageCore } = await import("../renderer/lib/pipeline/mcp-cores");
    await ocrPageCore(page, [0], undefined, progress);
    expect(progress).toHaveBeenCalledWith(2, 3);
  });

  it("does not mutate OCR text after regions change in flight", async () => {
    const page = { filePath: "page.png", textDetections: [{ id: "r1", bbox: {}, text: "old" }], layers: [] } as unknown as Page;
    stream.mockImplementation(async () => {
      page.textDetections[0] = { id: "replacement", bbox: {}, text: "kept" } as never;
      return { results: [{ index: 0, text: "bad overwrite" }] };
    });
    const { ocrPageCore } = await import("../renderer/lib/pipeline/mcp-cores");
    await expect(ocrPageCore(page, [0])).rejects.toThrow("OCR cancelled because page regions changed during the request");
    expect(page.textDetections[0].text).toBe("kept");
  });
});
