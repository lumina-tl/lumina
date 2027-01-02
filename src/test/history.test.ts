import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Page, PageLayer } from "../renderer/types";

const state = vi.hoisted(() => ({
  pages: [] as Page[],
  activePageIdx: 0,
  getActivePage(): Page { return this.pages[this.activePageIdx]; },
}));
vi.mock("../renderer/lib/state", () => ({ state }));
vi.mock("../renderer/lib/ui", () => ({ ui: { updatePageIndicator: vi.fn() } }));
vi.mock("../renderer/lib/canvas/index", () => ({ canvas: {
  _clearGroups: vi.fn(), render: vi.fn(), updateBoxToggle: vi.fn(), renderPageStrip: vi.fn(),
} }));
vi.mock("../renderer/lib/canvas/render", () => ({ invalidateComposite: vi.fn() }));
vi.mock("../renderer/lib/sidebar", () => ({ sidebar: { render: vi.fn() } }));
vi.mock("../renderer/lib/project/dirty", () => ({ markDirty: vi.fn() }));
vi.mock("../renderer/lib/canvas/tools/paint/shared", () => ({ hydrateCleanupCanvas: vi.fn() }));
vi.mock("../renderer/lib/canvas/tools/text/transformer", () => ({ resetTransformer: vi.fn() }));
vi.mock("../renderer/lib/canvas/detection/selection", () => ({ applyTextSelection: vi.fn() }));

vi.mock("../renderer/lib/i18n", () => ({}));
vi.mock("../renderer/lib/ui/icons", () => ({}));
vi.mock("../renderer/lib/ui/landing", () => ({}));
vi.mock("../renderer/lib/ui/context-menu", () => ({}));
vi.mock("../renderer/lib/models", () => ({}));
vi.mock("../renderer/lib/canvas/tools/text/editor", () => ({}));
vi.mock("../renderer/lib/canvas/tools/text/format-bar", () => ({}));

const { history } = await import("../renderer/lib/history");
const { canvas } = await import("../renderer/lib/canvas/index");
await import("../renderer/lib/canvas/pages");

class Bitmap {
  width = 1;
  height = 1;
  pixel = 0;
  getContext() { return { drawImage: (source: Bitmap) => { this.pixel = source.pixel; } }; }
}
const createElement = vi.fn(() => new Bitmap());

function page(fileName: string): Page {
  return { fileName, layers: [], textDetections: [], inpaintMasks: [], showDetBoxes: true,
    backgroundVisible: true } as unknown as Page;
}

describe("page history", () => {
  beforeEach(() => {
    vi.stubGlobal("HTMLCanvasElement", Bitmap);
    vi.stubGlobal("Image", class { src = ""; onload: (() => void) | null = null; });
    vi.stubGlobal("document", { getElementById: () => null, createElement });
    createElement.mockClear();
    state.pages = [page("one"), page("two")];
    state.activePageIdx = 0;
    history.reset();
  });
  afterEach(() => { vi.unstubAllGlobals(); });

  it("undoes and redoes crop independently per page", () => {
    const [first, second] = state.pages;
    first.crop = { x: 10, y: 20, w: 30, h: 40 };
    history.snapshot();
    state.activePageIdx = 1;
    second.crop = { x: 1, y: 2, w: 3, h: 4 };
    history.snapshot();
    history.undo();
    expect(second.crop).toBeNull();
    expect(first.crop).toEqual({ x: 10, y: 20, w: 30, h: 40 });
    history.redo();
    expect(second.crop).toEqual({ x: 1, y: 2, w: 3, h: 4 });
    state.activePageIdx = 0;
    history.undo();
    expect(first.crop).toBeNull();
    history.redo();
    expect(first.crop).toEqual({ x: 10, y: 20, w: 30, h: 40 });
  });

  it("restores mask detection IDs through undo and redo", () => {
    const first = state.getActivePage();
    first.inpaintMasks.push({ id: "m", bbox: { x: 0, y: 0, w: 10, h: 10 }, imagePath: "m.png", visible: true, opacity: 1, detectionIds: ["a", "b"] });
    history.snapshot();
    first.inpaintMasks[0].detectionIds!.push("c");
    history.snapshot();
    history.undo();
    expect(first.inpaintMasks[0].detectionIds).toEqual(["a", "b"]);
    history.redo();
    expect(first.inpaintMasks[0].detectionIds).toEqual(["a", "b", "c"]);
  });

  it("undoes and redoes edits on both sides of a reorder in sequence", () => {
    const [first, second] = state.pages;
    first.showDetBoxes = false;
    history.snapshot();
    canvas.reorderPage(0, 1);
    expect(state.getActivePage()).toBe(first);
    first.backgroundVisible = false;
    history.snapshotPage(first);
    history.undo();
    expect(first.backgroundVisible).toBe(true);
    expect(state.pages[0]).toBe(second);
    history.undo();
    expect(state.pages[0]).toBe(first);
    expect(state.getActivePage()).toBe(first);
    history.undo();
    expect(first.showDetBoxes).toBe(true);
    history.redo();
    expect(first.showDetBoxes).toBe(false);
    expect(state.pages[0]).toBe(first);
    history.redo();
    expect(state.pages[0]).toBe(second);
    history.redo();
    expect(first.backgroundVisible).toBe(false);
    expect(history.canRedo()).toBe(false);
  });

  it("drops competing redos when an edit or reorder creates a branch", () => {
    const first = state.getActivePage();
    canvas.reorderPage(0, 1);
    history.undo();
    first.showDetBoxes = false;
    history.snapshot();
    expect(history.canRedo()).toBe(false);
    history.undo();
    canvas.reorderPage(0, 1);
    expect(history.canRedo()).toBe(false);
  });

  it("discards another page's redo when a new reorder branches the project", () => {
    const [first] = state.pages;
    first.showDetBoxes = false;
    history.snapshot();
    history.undo();
    expect(history.canRedo()).toBe(true);
    state.activePageIdx = 1;
    canvas.reorderPage(0, 1);
    state.activePageIdx = state.pages.indexOf(first);
    expect(history.canRedo()).toBe(false);
    history.redo();
    expect(first.showDetBoxes).toBe(true);
  });

  it("shares a saved cleanup revision without letting later paint overwrite it", () => {
    const first = state.getActivePage();
    const live = new Bitmap();
    first.cleanupMask = { id: "paint", imagePath: "a.png", visible: true, opacity: 1,
      cleanupCanvas: live as unknown as HTMLCanvasElement, _hydrated: true };
    history.snapshot();
    first.showDetBoxes = false;
    history.snapshot();
    history.snapshot();
    expect(createElement).toHaveBeenCalledTimes(1);
    live.pixel = 1;
    first.cleanupMask.imagePath = "b.png";
    history.snapshot();
    history.undo();
    const restored = first.cleanupMask.cleanupCanvas as unknown as Bitmap;
    expect(restored.pixel).toBe(0);
    restored.pixel = 2;
    first.cleanupMask.imagePath = "c.png";
    history.snapshot();
    history.undo();
    expect(first.cleanupMask.cleanupCanvas).toMatchObject({ pixel: 0 });
  });

  it("does not reuse a forgotten page's image for the same layer ID", () => {
    const [first, second] = state.pages;
    first.layers = [{ id: "shared", type: "image", imageCanvas: new Bitmap() } as unknown as PageLayer];
    history.snapshot();
    state.pages = [second];
    history.forgetPage(first);
    second.layers = [{ id: "shared", type: "image" } as PageLayer];
    history.snapshot();
    history.undo();
    history.redo();
    expect(second.layers[0].imageCanvas).toBeUndefined();
  });

  it("never brings back a page forgotten before removal", () => {
    const [first, second] = state.pages;
    const third = page("three");
    state.pages.push(third);
    history.reset();
    history.forgetPage(third);
    state.pages.pop();
    canvas.reorderPage(0, 1);
    history.undo();
    expect(state.pages).toEqual([first, second]);
    history.redo();
    expect(state.pages).toEqual([second, first]);
  });

  it("retains only the latest 50 states and their image revisions", () => {
    const first = state.getActivePage();
    for (let i = 0; i < 51; i++) {
      const imageCanvas = Object.assign(new Bitmap(), { pixel: i });
      first.layers = [{ id: "image", type: "image", imageCanvas, opacity: i / 100 } as unknown as PageLayer];
      history.snapshot();
    }
    for (let i = 0; i < 49; i++) history.undo();
    expect(history.canUndo()).toBe(false);
    expect(first.layers[0].opacity).toBe(0.01);
    expect(first.layers[0].imageCanvas).toMatchObject({ pixel: 1 });
  });
});
