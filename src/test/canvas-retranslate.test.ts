import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Page, PageLayer } from "../renderer/types";
import type { MenuItem } from "../renderer/lib/ui/context-menu";

const mocks = vi.hoisted(() => ({
  page: null as Page | null,
  handlers: new Map<string, (event: unknown) => void>(),
  show: vi.fn(),
  retranslate: vi.fn(),
  nodes: [] as { destroy: () => void }[],
}));
vi.mock("../renderer/lib/state", () => ({ state: { activeTool: "select", getActivePage: () => mocks.page } }));
vi.mock("../renderer/lib/canvas/index", () => ({ canvas: { getLayer: () => ({ add: vi.fn(), draw: vi.fn() }), selectLayer: vi.fn() } }));
vi.mock("../renderer/lib/canvas/tools/text/shared", () => ({ layerTextNodes: mocks.nodes, isEditing: () => false }));
vi.mock("../renderer/lib/canvas/tools/text/node-factory", () => ({ makeNode: () => ({ on: (name: string, handler: (event: unknown) => void) => mocks.handlers.set(name, handler), draggable: vi.fn(), destroy: vi.fn() }), makeImageLayerNode: vi.fn(), makeShapeLayerNode: vi.fn() }));
vi.mock("../renderer/lib/canvas/tools/text/transformer", () => ({ resetTransformer: vi.fn(), syncTransformerSelection: vi.fn() }));
vi.mock("../renderer/lib/canvas/tools/text/editor", () => ({ refreshEditingState: vi.fn() }));
vi.mock("../renderer/lib/canvas/tools/text/format-bar", () => ({ syncFormatBarFromSelection: vi.fn() }));
vi.mock("../renderer/lib/canvas/tools/text/perspective", () => ({ addPerspectiveImage: vi.fn() }));
vi.mock("../renderer/lib/canvas/tools/text/perspective-editor", () => ({ setPerspectivePreviewFactory: vi.fn() }));
vi.mock("../renderer/lib/canvas/detection/groups", () => ({}));
vi.mock("../renderer/lib/canvas/detection/group-registry", () => ({ groupRegistry: {} }));
vi.mock("../renderer/lib/canvas/render", () => ({ TEXT_COLOR: "#fff" }));
vi.mock("../renderer/lib/sidebar", () => ({ sidebar: { render: vi.fn() } }));
vi.mock("../renderer/lib/history", () => ({ history: {} }));
vi.mock("../renderer/lib/ui/tools", () => ({ tools: {} }));
vi.mock("../renderer/lib/logger", () => ({ log: { debug: vi.fn() } }));
vi.mock("../renderer/lib/mask-relations", () => ({}));
vi.mock("../renderer/lib/canvas/smart-guides", () => ({}));
vi.mock("../renderer/lib/canvas/tools/pen/direct-select", () => ({}));
vi.mock("../renderer/lib/ui/context-menu", () => ({ contextMenu: { show: mocks.show } }));
vi.mock("../renderer/lib/pipeline/translate", () => ({ translate: { retranslateLayer: mocks.retranslate } }));
vi.mock("../renderer/lib/i18n", () => ({ t: (key: string) => key }));

const { renderLayerTextNodes } = await import("../renderer/lib/canvas/tools/text/nodes");

function menu(layer: Partial<PageLayer>, options: { detectionId?: string; selected?: string[] } = {}): MenuItem[] {
  const current = { id: "one", type: "text-dialogue", visible: true, source: "hello", ...layer } as PageLayer;
  mocks.page = { layers: [current], textDetections: options.detectionId ? [{ id: options.detectionId, inpainted: true }] : [], _selectedLayerIds: options.selected ?? ["one"] } as unknown as Page;
  // A missing linked detection prevents node rendering; exercise that menu by removing it after rendering.
  if (!options.detectionId && current.type === "text-dialogue") mocks.page.textDetections = [{ id: "temporary", inpainted: true }] as Page["textDetections"];
  const originalId = current.detectionId;
  if (!options.detectionId && current.type === "text-dialogue") current.detectionId = undefined;
  renderLayerTextNodes();
  current.detectionId = originalId;
  if (!options.detectionId) mocks.page.textDetections = [];
  if (options.selected?.includes("two")) mocks.page.layers.push({ id: "two", type: "text-free" } as PageLayer);
  mocks.handlers.get("contextmenu")!({ target: { name: () => "text" }, evt: { preventDefault: vi.fn(), clientX: 1, clientY: 2 } });
  return mocks.show.mock.lastCall![2] as MenuItem[];
}

describe("canvas retranslate menu", () => {
  beforeEach(() => { vi.clearAllMocks(); mocks.handlers.clear(); });
  it.each([{ detectionId: "det" }, {}])("offers action for linked or legacy dialogue: %s", async (layer) => {
    const items = menu(layer, { detectionId: "det" });
    const action = items.find((item) => item.label === "layers.retranslate");
    expect(action).toBeDefined();
    action!.action!();
    await vi.waitFor(() => expect(mocks.retranslate).toHaveBeenCalledWith("one"));
  });
  it("omits action for free text, locked, empty source, or missing detection", () => {
    for (const layer of [{ type: "text-free" }, { locked: true }, { source: "" }, { detectionId: "missing" }]) {
      const items = menu(layer as Partial<PageLayer>, layer.detectionId ? {} : { detectionId: "det" });
      expect(items.some((item) => item.label === "layers.retranslate")).toBe(false);
    }
  });
  it("omits action for whitespace-only source even when translation is visible", () => {
    const items = menu({ source: " \t\n ", translation: "translated" }, { detectionId: "det" });
    expect(items.some((item) => item.label === "layers.retranslate")).toBe(false);
  });
  it("omits action for multi-selection", () => {
    const items = menu({}, { detectionId: "det", selected: ["one", "two"] });
    expect(items.some((item) => item.label === "layers.retranslate")).toBe(false);
  });
});
