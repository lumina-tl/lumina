import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Page } from "../renderer/types";

const mocks = vi.hoisted(() => ({
  page: null as Page | null,
  post: vi.fn(),
  state: { isTranslating: false, getActivePage: () => mocks.page },
}));
vi.mock("../renderer/lib/state", () => ({ state: mocks.state }));
vi.mock("../renderer/lib/storage", () => ({ getItem: () => null }));
vi.mock("../renderer/lib/i18n", () => ({ t: (key: string) => key }));
vi.mock("../renderer/lib/ui", () => ({ ui: { toast: vi.fn(), dismissToast: vi.fn() } }));
vi.mock("../renderer/lib/history", () => ({ history: { snapshot: vi.fn() } }));
vi.mock("../renderer/lib/canvas/index", () => ({ canvas: { render: vi.fn() } }));
vi.mock("../renderer/lib/sidebar", () => ({ sidebar: { render: vi.fn() } }));
vi.mock("../renderer/lib/canvas/detection/selection", () => ({ textIdxForLayerId: () => null, ensureDialogueLayerForTextIdx: vi.fn() }));
vi.mock("../renderer/lib/canvas/tools/text/vertical-reflow", () => ({ reflowVerticalLayerBbox: vi.fn() }));
vi.mock("../renderer/lib/logger", () => ({ log: { debug: vi.fn(), error: vi.fn() } }));

const { translate } = await import("../renderer/lib/pipeline/translate");

describe("retranslate request", () => {
  beforeEach(() => {
    mocks.state.isTranslating = false;
    mocks.post.mockReset().mockResolvedValue({ results: [{ index: 0, text: "New" }] });
    vi.stubGlobal("window", { lumina: { apiPost: mocks.post } });
  });

  it.each(["Old translation", "", "  \n "])("handles previous target %j", async (previous) => {
    mocks.page = { layers: [
      { id: "other", type: "text-dialogue", source: "Neighbor", translation: "Context" },
      { id: "target", type: "text-dialogue", source: "Original", translation: previous },
    ], textDetections: [] } as unknown as Page;
    await translate.retranslateLayer("target");
    expect(mocks.post).toHaveBeenCalledOnce();
    const [url, request] = mocks.post.mock.calls[0];
    expect(url).toBe("/translate");
    expect(request.texts).toEqual(["Original"]);
    expect(request.types).toEqual(["text_bubble"]);
    expect(request.previousLines).toEqual([request.pageContext]);
    expect(request.pageContext).toContain('[Line 1]\nSource: "Neighbor"\nTranslation: "Context"');
    const target = '[Line 2 - TARGET TO RETRANSLATE]\nSource: "Original"';
    if (previous.trim()) {
      expect(request.pageContext).toContain(`${target}\nPrevious target translation: "Old translation"`);
      expect(request.pageContext).toContain("Review this translation against the source and page context.");
      expect(request.pageContext).toContain("Prefer a natural alternative if equally accurate; keep the previous translation if it is the most appropriate.");
      expect(request.pageContext).toContain("Preserve the required response format.");
    } else {
      expect(request.pageContext).toBe(`[Line 1]\nSource: "Neighbor"\nTranslation: "Context"\n\n${target}`);
    }
  });
});
