import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Page } from "../renderer/types";

const apiPost = vi.fn();
vi.mock("../renderer/lib/models", () => ({ models: { selectedModel: () => "rtdetr" } }));
vi.mock("../renderer/lib/canvas/detection/selection", () => ({ ensureDialogueLayerForTextIdx: vi.fn(), alignDialogueLayerToDet: vi.fn() }));

describe("MCP detection core", () => {
  beforeEach(() => {
    vi.stubGlobal("document", { createElement: () => ({ getContext: () => ({ measureText: () => ({ width: 0 }) }) }) });
    apiPost.mockReset();
    vi.stubGlobal("window", { lumina: { apiPost } });
  });

  it("refuses pages with existing content without calling detection", async () => {
    const { detectMcpPageCore } = await import("../renderer/lib/pipeline/mcp-cores");
    const page = { filePath: "page.png", textDetections: [{ id: "text-0" }], layers: [] } as unknown as Page;
    await expect(detectMcpPageCore(page)).rejects.toThrow("Detection refused: page already has regions or text layers");
    expect(apiPost).not.toHaveBeenCalled();
  });

  it("allows the MCP core to detect an empty page", async () => {
    apiPost.mockResolvedValue({ textDetections: [], maskPath: null });
    const { detectMcpPageCore } = await import("../renderer/lib/pipeline/mcp-cores");
    const page = { filePath: "page.png", textDetections: [], layers: [] } as unknown as Page;
    await expect(detectMcpPageCore(page)).resolves.toMatchObject({ textDetections: [] });
    expect(apiPost).toHaveBeenCalledWith("/detect", { imagePath: "page.png", model: "rtdetr" });
  });
});
