import { beforeEach, describe, expect, it, vi } from "vitest";
import { defaultTypography, type Page, type PageLayer } from "../renderer/types";

let scaleRatio = 1;
let editingLayerId: string | null = null;
const preferences = new Map<string, string>();
const mockCanvas = {
  getScaleRatio: vi.fn(() => scaleRatio),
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
  imgToStage: (x: number, y: number) => ({ x: x * scaleRatio, y: y * scaleRatio }),
  getEditingLayerId: () => editingLayerId,
}));
vi.mock("../renderer/lib/sidebar/type-section/index", () => ({ typeSection: { apply: vi.fn() } }));
vi.mock("../renderer/lib/ui/icons", () => ({ createIcons: vi.fn() }));
vi.mock("../renderer/lib/canvas/tools/text/editor", () => ({ removeEditor: vi.fn(), getEditorSelection: () => null }));
vi.mock("../renderer/lib/canvas/tools/text/spans", () => ({ getStyleAtSelection: vi.fn() }));
vi.mock("../renderer/lib/utils/font-loader", () => ({ fontDisplayName: (name: string) => name }));
vi.mock("../renderer/lib/i18n", () => ({ t: (key: string) => key }));
vi.mock("../renderer/lib/storage", () => ({
  getItem: (key: string) => preferences.get(key) ?? null,
  setItem: (key: string, value: string) => preferences.set(key, value),
}));

const { acquirePerspectiveFormatBar, releasePerspectiveFormatBar, hideFormatBar, showFormatBar, syncFormatBarFromSelection, updateFormatBarPosition, isFormatBarEnabled, setFormatBarEnabled } =
  await import("../renderer/lib/canvas/tools/text/format-bar");

type FakeElement = {
  style: Record<string, string>;
  classList: { add: (...names: string[]) => void; remove: (...names: string[]) => void; toggle: (name: string, force?: boolean) => void };
  children: FakeElement[];
  appendChild: (child: FakeElement) => void;
  replaceChildren: () => void;
  addEventListener: (type: string, listener: (event: unknown) => void) => void;
  listeners: Map<string, (event: unknown) => void>;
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
    replaceChildren() { this.children.length = 0; },
    listeners: new Map(),
    addEventListener(type: string, listener: (event: unknown) => void) { this.listeners.set(type, listener); },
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
    _selectedFromSidebar: false,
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
let windowListeners: Map<string, (event: unknown) => void>;

beforeEach(() => {
  preferences.clear();
  editingLayerId = null;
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
  windowListeners = new Map<string, (event: unknown) => void>();
  vi.stubGlobal("window", {
    innerWidth: 800, innerHeight: 600, setTimeout, clearTimeout,
    addEventListener: (type: string, listener: (event: unknown) => void) => windowListeners.set(type, listener),
    removeEventListener: (type: string) => windowListeners.delete(type),
  });
  mockState.activeTool = "select";
  scaleRatio = 1;
});

describe("format bar selection visibility", () => {
  it("hides the empty perspective bar when the format bar is disabled", () => {
    setPage([makeLayer("dialogue", "text-dialogue")]);
    setFormatBarEnabled(false);
    acquirePerspectiveFormatBar();
    expect(bar?.style.display).toBe("flex");
    releasePerspectiveFormatBar();
    expect(bar?.style.display).toBe("none");
  });

  it("restores the enabled format bar after perspective editing", () => {
    setPage([makeLayer("dialogue", "text-dialogue")]);
    acquirePerspectiveFormatBar();
    releasePerspectiveFormatBar();
    expect(bar?.style.display).toBe("flex");
    expect(bar?.children.length).toBeGreaterThan(0);
  });

  it("closes and persists the preference until restored for the selected text", () => {
    setPage([makeLayer("dialogue", "text-dialogue")]);
    expect(isFormatBarEnabled()).toBe(true);
    showFormatBar("dialogue");
    const close = bar?.children.find((child) => (child as FakeElement & { id?: string }).id === "format-close-btn");
    expect(close).toBeDefined();
    close?.listeners.get("click")?.({});
    expect(preferences.get("lumina-text-format-bar-enabled")).toBe("false");
    expect(bar?.style.display).toBe("none");
    syncFormatBarFromSelection();
    showFormatBar("dialogue", { editing: true });
    expect(bar?.style.display).toBe("none");
    setFormatBarEnabled(true);
    expect(preferences.get("lumina-text-format-bar-enabled")).toBe("true");
    expect(bar?.style.display).toBe("flex");
  });

  it("restores the bar in editing mode without changing the editor", () => {
    setPage([makeLayer("dialogue", "text-dialogue")]);
    editingLayerId = "dialogue";
    setFormatBarEnabled(false);
    setFormatBarEnabled(true);
    expect(bar?.style.display).toBe("flex");
    expect(bar?.children.some((child) => child.innerHTML.includes('data-lucide="check"'))).toBe(true);
  });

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

  it("hides bar for layer-list selection", () => {
    const page = setPage([makeLayer("dialogue", "text-dialogue")]);
    page._selectedFromSidebar = true;
    syncFormatBarFromSelection();
    expect(bar?.style.display ?? "none").toBe("none");
  });

  it("shows bar for canvas object selection", () => {
    const page = setPage([makeLayer("dialogue", "text-dialogue")]);
    page._selectedFromSidebar = false;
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

  it("positions bar below text with breathing room by default", () => {
    setPage([makeLayer("dialogue", "text-dialogue")]);
    showFormatBar("dialogue");
    updateFormatBarPosition();
    expect(bar?.style.top).toBe("102px");
    expect(bar?.style.transform).toBe("scale(1)");
  });

  it("uses zoom-adjusted gap and preserves flipped placement", () => {
    setPage([makeLayer("dialogue", "text-dialogue")]);
    scaleRatio = 1.5;
    showFormatBar("dialogue");
    expect(bar?.style.top).toBe("153px");
    bar?.children[1].listeners.get("click")?.({});
    expect(bar?.style.top).toBe("153px");
  });

  it("clamps visual toolbar footprint at min and max scale", () => {
    setPage([makeLayer("dialogue", "text-dialogue")]);
    scaleRatio = 0.25;
    showFormatBar("dialogue");
    expect(bar?.style.transform).toBe("scale(0.65)");
    scaleRatio = 2;
    updateFormatBarPosition();
    expect(bar?.style.transform).toBe("scale(1.25)");
  });

  it("clamps visual toolbar footprint to viewport edges at maximum scale", () => {
    container.clientWidth = 400;
    container.clientHeight = 100;
    scaleRatio = 2;
    setPage([makeLayer("dialogue", "text-dialogue")]);
    showFormatBar("dialogue");
    const scale = 1.25;
    const left = Number.parseFloat(bar?.style.left ?? "0");
    const top = Number.parseFloat(bar?.style.top ?? "0");
    expect(left).toBeGreaterThanOrEqual(8);
    expect(left + (bar?.offsetWidth ?? 280) * scale).toBeLessThanOrEqual(container.clientWidth - 8);
    expect(top).toBeGreaterThanOrEqual(8);
    expect(top + (bar?.offsetHeight ?? 32) * scale).toBeLessThanOrEqual(container.clientHeight - 8);
  });

  it("falls back above when bar has room above and no room below", () => {
    container.clientHeight = 200;
    const layer = makeLayer("dialogue", "text-dialogue");
    layer.bbox.y = 120;
    setPage([layer]);
    showFormatBar("dialogue");
    const top = Number.parseFloat(bar?.style.top ?? "0");
    const footprint = (bar?.offsetHeight ?? 32) * 1;
    expect(top).toBeLessThan(layer.bbox.y);
    expect(top).toBeGreaterThanOrEqual(8);
    expect(top + footprint).toBeLessThanOrEqual(layer.bbox.y - 32);
  });

  it.each([
    [0.25, 0.65],
    [2, 1.25],
  ])("clamps dragged visual edges at raw scale ratio %s", (ratio, scale) => {
    const layer = makeLayer("dialogue", "text-dialogue");
    setPage([layer]);
    scaleRatio = ratio;
    showFormatBar("dialogue");
    const initialLeft = Number.parseFloat(bar?.style.left ?? "0");
    const initialTop = Number.parseFloat(bar?.style.top ?? "0");
    bar?.children[0].listeners.get("mousedown")?.({
      preventDefault: vi.fn(), stopPropagation: vi.fn(), clientX: 10, clientY: 10,
    });
    windowListeners.get("mousemove")?.({ clientX: 10_000, clientY: 10_000 });

    const left = Number.parseFloat(bar?.style.left ?? "0");
    const top = Number.parseFloat(bar?.style.top ?? "0");
    expect(left).toBeGreaterThanOrEqual(initialLeft);
    expect(top).toBeGreaterThanOrEqual(initialTop);
    expect(left + (bar?.offsetWidth ?? 280) * scale).toBeLessThanOrEqual(container.clientWidth - 8);
    expect(top + (bar?.offsetHeight ?? 32) * scale).toBeLessThanOrEqual(container.clientHeight - 8);
    expect(bar?.style.transform).toBe(`scale(${scale})`);
  });

  it("starts drag from CSS coordinates when offsets differ", () => {
    const layer = makeLayer("dialogue", "text-dialogue");
    setPage([layer]);
    showFormatBar("dialogue");
    if (!bar) throw new Error("format bar not created");
    bar.style.left = "120px";
    bar.style.top = "140px";
    bar.offsetLeft = 20;
    bar.offsetTop = 30;

    bar.children[0].listeners.get("mousedown")?.({
      preventDefault: vi.fn(), stopPropagation: vi.fn(), clientX: 10, clientY: 10,
    });
    windowListeners.get("mousemove")?.({ clientX: 15, clientY: 17 });

    expect(bar.style.left).toBe("125px");
    expect(bar.style.top).toBe("147px");
  });

  it("preserves custom drag placement across zoom and position updates", () => {
    const layer = makeLayer("dialogue", "text-dialogue");
    setPage([layer]);
    showFormatBar("dialogue");
    const handle = bar?.children[0];
    handle?.listeners.get("mousedown")?.({
      preventDefault: vi.fn(), stopPropagation: vi.fn(), clientX: 10, clientY: 10,
    });
    windowListeners.get("mousemove")?.({ clientX: 30, clientY: 25 });
    windowListeners.get("mouseup")?.({});
    const originalLeft = Number.parseFloat(bar?.style.left ?? "0");
    const originalTop = Number.parseFloat(bar?.style.top ?? "0");
    const originalDx = originalLeft - layer.bbox.x * scaleRatio;
    const originalDy = originalTop - layer.bbox.y * scaleRatio;
    expect(originalLeft).toBeGreaterThan(0);
    expect(originalTop).toBeGreaterThan(0);

    scaleRatio = 2;
    updateFormatBarPosition();
    const updatedLeft = Number.parseFloat(bar?.style.left ?? "0");
    const updatedTop = Number.parseFloat(bar?.style.top ?? "0");
    expect(updatedLeft - layer.bbox.x * scaleRatio).toBe(originalDx * scaleRatio);
    expect(updatedTop - layer.bbox.y * scaleRatio).toBe(originalDy * scaleRatio);
    updateFormatBarPosition();
    expect(bar?.style.left).toBe(`${updatedLeft}px`);
    expect(bar?.style.top).toBe(`${updatedTop}px`);
  });
});
