import { beforeEach, describe, expect, it, vi } from "vitest";
import { defaultTypography, type Page, type PageLayer } from "../renderer/types";

const mockCanvas = {
  getScaleRatio: () => 1,
  render: vi.fn(),
};
const mockState = {
  activeTool: "select",
  activePageIdx: 0,
  pages: [] as Page[],
  getActivePage: () => mockState.pages[mockState.activePageIdx] ?? null,
};

vi.mock("../renderer/lib/canvas/index", () => ({ canvas: mockCanvas }));
vi.mock("../renderer/lib/history", () => ({ history: { snapshot: vi.fn() } }));
vi.mock("../renderer/lib/sidebar", () => ({ sidebar: { render: vi.fn() } }));
vi.mock("../renderer/lib/canvas/tools/text/box-fit", () => ({ fitBoxToText: vi.fn() }));
vi.mock("../renderer/lib/state", () => ({ state: mockState }));
vi.mock("../renderer/lib/canvas/tools/text/shared", () => ({
  imgToStage: (x: number, y: number) => ({ x, y }),
  getEditingLayerId: () => null,
}));
vi.mock("../renderer/lib/sidebar/type-section/index", () => ({ typeSection: { apply: vi.fn() } }));
vi.mock("../renderer/lib/ui/icons", () => ({ createIcons: vi.fn() }));
vi.mock("../renderer/lib/canvas/tools/text/editor", () => ({ removeEditor: vi.fn(), getEditorSelection: () => null }));
vi.mock("../renderer/lib/canvas/tools/text/spans", () => ({ getStyleAtSelection: vi.fn() }));
vi.mock("../renderer/lib/utils/font-loader", () => ({ fontDisplayName: (name: string) => name }));
vi.mock("../renderer/lib/i18n", () => ({ t: (key: string) => key }));

const { hideFormatBar, showFormatBar, syncFormatBarFromSelection } =
  await import("../renderer/lib/canvas/tools/text/format-bar");

type FakeElement = {
  style: Record<string, string>;
  classList: { add: (...names: string[]) => void; remove: (...names: string[]) => void; toggle: (name: string, force?: boolean) => void };
  children: FakeElement[];
  appendChild: (child: FakeElement) => void;
  addEventListener: ReturnType<typeof vi.fn>;
  setAttribute: ReturnType<typeof vi.fn>;
  getAttribute: () => null;
  querySelectorAll: () => never[];
  innerHTML: string;
  textContent: string;
  offsetWidth: number;
  offsetHeight: number;
  offsetLeft: number;
  offsetTop: number;
  clientWidth: number;
  clientHeight: number;
};

function fakeElement(): FakeElement {
  const classes = new Set<string>();
  return {
    style: {} as Record<string, string>,
    classList: {
      add: (...names: string[]) => names.forEach((name) => classes.add(name)),
      remove: (...names: string[]) => names.forEach((name) => classes.delete(name)),
      toggle: (name: string, force?: boolean) => force ? classes.add(name) : classes.delete(name),
    },
    children: [] as ReturnType<typeof fakeElement>[],
    appendChild(child: ReturnType<typeof fakeElement>) { this.children.push(child); },
    addEventListener: vi.fn(),
    setAttribute: vi.fn(),
    getAttribute: () => null,
    querySelectorAll: () => [],
    innerHTML: "",
    textContent: "",
    offsetWidth: 280,
    offsetHeight: 32,
    offsetLeft: 0,
    offsetTop: 0,
    clientWidth: 800,
    clientHeight: 600,
  };
}

function makeLayer(id: string, type: PageLayer["type"]): PageLayer {
  return {
    id,
    type,
    bbox: { x: 20, y: 30, w: 100, h: 40 },
    source: "",
    translation: "Text",
    typography: defaultTypography(),
    visible: true,
    opacity: 1,
  } as PageLayer;
}

function setPage(layers: PageLayer[], selectedId = layers[0]?.id): Page {
  const page = {
    filePath: "/tmp/page.png",
    fileName: "page.png",
    image: null,
    naturalWidth: 800,
    naturalHeight: 1200,
    textDetections: [],
    layers,
    inpaintMasks: [],
    cleanupMask: null,
    backgroundVisible: true,
    _selectedTextIdx: null,
    _selectedLayerId: selectedId ?? null,
    _selectedLayerIds: selectedId ? [selectedId] : [],
    _selectedFromDetection: false,
    _expandedLayerId: null,
    _selectedMaskId: null,
  } as Page;
  mockState.pages = [page];
  mockState.activePageIdx = 0;
  return page;
}

let container: FakeElement;
let createdElements: FakeElement[];
let bar: FakeElement | null = null;

beforeEach(() => {
  hideFormatBar();
  container = fakeElement();
  createdElements = [];
  vi.stubGlobal("document", {
    getElementById: (id: string) => id === "canvas-container" ? container : id === "text-format-bar" ? bar : null,
    createElement: () => {
      const element = fakeElement();
      createdElements.push(element);
      if (createdElements.length === 1 && bar === null) bar = element;
      return element;
    },
  });
  vi.stubGlobal("window", { innerWidth: 800, innerHeight: 600, setTimeout, clearTimeout });
  mockState.activeTool = "select";
});

describe("format bar selection visibility", () => {
  it("hides bar for detection selection", () => {
    hideFormatBar();
    const page = setPage([makeLayer("dialogue", "text-dialogue")]);
    page._selectedFromDetection = true;
    syncFormatBarFromSelection();
    expect(bar?.style.display ?? "none").toBe("none");
  });

  it("shows bar for one selected text layer among text layers", () => {
    setPage([makeLayer("dialogue", "text-dialogue"), makeLayer("free", "text-free")], "dialogue");
    syncFormatBarFromSelection();
    expect(bar?.style.display ?? "none").toBe("flex");
  });

  it("hides bar for non-text layer", () => {
    const page = setPage([makeLayer("shape", "shape")]);
    page._selectedFromDetection = false;
    syncFormatBarFromSelection();
    expect(bar?.style.display ?? "none").toBe("none");
  });

  it("hides bar for paint tool", () => {
    setPage([makeLayer("dialogue", "text-dialogue")]);
    mockState.activeTool = "brush";
    syncFormatBarFromSelection();
    expect(bar?.style.display ?? "none").toBe("none");
  });

  it("keeps bar visible during editing mode", () => {
    setPage([makeLayer("dialogue", "text-dialogue")]);
    showFormatBar("dialogue", { editing: true });
    syncFormatBarFromSelection();
    expect(bar?.style.display ?? "none").toBe("flex");
  });
});
