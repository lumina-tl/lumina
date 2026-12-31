import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Page } from "../renderer/types";

vi.stubGlobal("document", { getElementById: () => null, addEventListener: () => {}, createElement: () => ({ getContext: () => ({ measureText: () => ({ width: 8 }) }) }) });

const mocks = vi.hoisted(() => ({
  state: { pages: [] as Page[], activePageIdx: 0, editingPerspectiveLayerId: null as string | null, getActivePage(): Page | null { return this.pages[this.activePageIdx] ?? null; } },
  updateBoxToggle: vi.fn(),
}));
vi.mock("../renderer/lib/state", () => ({ state: mocks.state }));
vi.mock("../renderer/lib/ui", () => ({ ui: { updatePageIndicator: vi.fn(), toast: vi.fn(), dismissToast: vi.fn(), updateToast: vi.fn() } }));
vi.mock("../renderer/lib/i18n", () => ({ t: (key: string) => key, onLanguageChange: () => () => {} }));
vi.mock("../renderer/lib/storage", () => ({ getItem: vi.fn(() => null), setItem: vi.fn(), removeItem: vi.fn() }));
vi.mock("../renderer/lib/models", () => ({ models: { selectedModel: () => "test" } }));
vi.mock("../renderer/lib/logger", () => ({ log: { debug: vi.fn(), error: vi.fn() } }));
vi.mock("../renderer/lib/pipeline/inpaint-variants", () => ({ showInpaintVariants: vi.fn() }));
vi.mock("../renderer/lib/pipeline/inpaint-preferences", () => ({ getRetryVariantCount: () => 1 }));
vi.mock("../renderer/lib/canvas/index", () => ({ canvas: { _clearGroups: vi.fn(), render: vi.fn(), updateBoxToggle: mocks.updateBoxToggle, renderPageStrip: vi.fn() } }));
vi.mock("../renderer/lib/canvas/render", () => ({ invalidateComposite: vi.fn() }));
vi.mock("../renderer/lib/sidebar", () => ({ sidebar: { render: vi.fn() } }));
vi.mock("../renderer/lib/project/dirty", () => ({ markDirty: vi.fn() }));
vi.mock("../renderer/lib/canvas/tools/paint/shared", () => ({ hydrateCleanupCanvas: vi.fn() }));
vi.mock("../renderer/lib/canvas/tools/text/transformer", () => ({ resetTransformer: vi.fn() }));
vi.mock("../renderer/lib/canvas/detection/selection", () => ({ applyTextSelection: vi.fn() }));

const { history } = await import("../renderer/lib/history");
const { inpaint } = await import("../renderer/lib/pipeline/inpaint");
const storage = await import("../renderer/lib/storage");

function page(): Page {
  return { fileName: "page.png", textDetections: [{ id: "one", visible: true }, { id: "two", visible: false }], layers: [], inpaintMasks: [], cleanupMask: null, showDetBoxes: true, _selectedTextIdx: null, _selectedLayerId: null } as unknown as Page;
}

describe("detection visibility history", () => {
  beforeEach(() => { vi.stubGlobal("document", { getElementById: () => null, addEventListener: () => {}, createElement: () => ({ getContext: () => ({ measureText: () => ({ width: 8 }) }) }) }); mocks.state.pages = [page(), page()]; mocks.state.activePageIdx = 0; vi.clearAllMocks(); history.reset(); });

  it("restores overlay and individual visibility on undo and redo after inpaint", async () => {
    const current = mocks.state.pages[0];
    vi.stubGlobal("window", { lumina: { apiPostStream: vi.fn().mockResolvedValue({ patches: [] }) } });
    await inpaint.run();
    expect(current.showDetBoxes).toBe(false);
    expect(current.textDetections.map((d) => d.visible)).toEqual([true, false]);
    history.undo();
    expect(current.showDetBoxes).toBe(true);
    expect(current.textDetections.map((d) => d.visible)).toEqual([true, false]);
    expect(current.textDetections[0].inpainted).toBeUndefined();
    expect(mocks.updateBoxToggle).toHaveBeenCalled();
    history.redo();
    expect(current.showDetBoxes).toBe(false);
    expect(current.textDetections.map((d) => d.visible)).toEqual([true, false]);
    expect(current.textDetections[0].inpainted).toBe(true);
  });

  it("preserves individually hidden boxes when the inpaint preference keeps overlays visible", async () => {
    const current = mocks.state.pages[0];
    vi.mocked(storage.getItem).mockReturnValueOnce("true");
    vi.stubGlobal("window", { lumina: { apiPostStream: vi.fn().mockResolvedValue({ patches: [] }) } });
    await inpaint.run();
    expect(current.showDetBoxes).toBe(true);
    expect(current.textDetections.map((d) => d.visible)).toEqual([true, false]);
  });

  it("records inpaint on its original page after switching pages", async () => {
    const [first, second] = mocks.state.pages;
    let resolve!: (result: unknown) => void;
    vi.stubGlobal("window", { lumina: { apiPostStream: () => new Promise((done) => { resolve = done; }) } });
    const running = inpaint.run();
    mocks.state.activePageIdx = 1;
    resolve({ patches: [] });
    await running;
    expect(first.showDetBoxes).toBe(false);
    expect(second.showDetBoxes).toBe(true);
    mocks.state.activePageIdx = 0;
    history.undo();
    expect(first.showDetBoxes).toBe(true);
  });

  it("leaves detection visibility unchanged if inpaint fails", async () => {
    const current = mocks.state.pages[0];
    vi.stubGlobal("window", { lumina: { apiPostStream: vi.fn().mockRejectedValue(new Error("failed")) } });
    await inpaint.run();
    expect(current.showDetBoxes).toBe(true);
    expect(current.textDetections.map((d) => d.visible)).toEqual([true, false]);
    expect(history.canUndo()).toBe(false);
  });

  it("restores visibility independently for each page", () => {
    const [first, second] = mocks.state.pages;
    first.showDetBoxes = false;
    history.snapshotPage(first);
    mocks.state.activePageIdx = 1;
    expect(second.showDetBoxes).toBe(true);
    history.undo();
    expect(second.showDetBoxes).toBe(true);
    mocks.state.activePageIdx = 0;
    history.undo();
    expect(first.showDetBoxes).toBe(true);
  });
});
