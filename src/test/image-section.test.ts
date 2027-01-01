import { beforeEach, describe, expect, it, vi } from "vitest";
import { defaultTypography, type PageLayer } from "../renderer/types";
import { modelSize } from "../shared/types/model";

describe("model size display", () => {
  const model = { id: "x", name: "x", kind: "detect", ready: false, size: null };
  it("distinguishes estimates, actual sizes, and unknown values", () => {
    expect(modelSize({ ...model, download_size: 1048576 })).toBe("≈ 1.0 MB");
    expect(modelSize({ ...model, ready: true, size: 2097152, download_size: 1048576 })).toBe("2.0 MB");
    expect(modelSize(model)).toBe("—");
    expect(modelSize({ ...model, ready: true, download_size: 1048576 })).toBe("—");
  });
});

const mock = vi.hoisted(() => ({ page: null as { layers: PageLayer[]; _selectedLayerId: string | null } | null, render: vi.fn(), scheduleRender: vi.fn(), thumbnails: vi.fn(), snapshot: vi.fn() }));
vi.mock("../renderer/lib/state", () => ({ state: { getActivePage: () => mock.page } }));
vi.mock("../renderer/lib/canvas/index", () => ({ canvas: { render: mock.render, scheduleRender: mock.scheduleRender } }));
vi.mock("../renderer/lib/history", () => ({ history: { snapshot: mock.snapshot } }));
vi.mock("../renderer/lib/ui/icons", () => ({ createIcons: vi.fn() }));
vi.mock("../renderer/lib/ui/dropdown", () => ({ createDropdown: vi.fn() }));
vi.mock("../renderer/lib/sidebar/layer-list", () => ({ renderLayerThumbnails: mock.thumbnails }));

import { buildImageSection } from "../renderer/lib/sidebar/image-section";
import { defaultImageAdjustments } from "../renderer/lib/canvas/image-adjustments";

class FakeNode {
  className = "";
  id = "";
  dataset: Record<string, string> = {};
  innerHTML = "";
  removed = false;
  listeners = new Map<string, EventListener>();
  attributes = new Map<string, string>();
  selectors = new Map<string, FakeNode>();
  groups = new Map<string, FakeNode[]>();
  value = "";
  textContent: string | null = "";
  hidden = false;
  disabled = false;
  popoverOpen = false;
  offsetHeight = 200;
  showPopover() { this.popoverOpen = true; }
  hidePopover() { this.popoverOpen = false; }
  matches(selector: string) { return selector === ":popover-open" && this.popoverOpen; }
  getBoundingClientRect() { return { left: 100, bottom: 150, width: 150 }; }
  focus = vi.fn();
  style = { setProperty: vi.fn(), left: "", top: "", width: "" };
  parentElement: FakeNode | null = null;
  setAttribute(name: string, value: string) { this.attributes.set(name, value); }
  getAttribute(name: string) { return this.attributes.get(name) ?? null; }
  appendChild() {}
  remove() { this.removed = true; }
  contains(target: unknown) { return target === this; }
  closest(selector: string) { return selector === "#btn-undo, #btn-redo" && (this.id === "btn-undo" || this.id === "btn-redo") ? this : null; }
  addEventListener(type: string, listener: EventListener) { this.listeners.set(type, listener); }
  querySelector(selector: string) { return this.selectors.get(selector) ?? null; }
  querySelectorAll(selector: string) { return selector === "[data-action]" ? this.buttons : this.groups.get(selector) ?? []; }
  buttons: FakeNode[] = [];
}
let pointerListener: EventListener | null;
let created: FakeNode[];
let prepareModal: (node: FakeNode) => void;
beforeEach(() => {
  pointerListener = null;
  created = [];
  prepareModal = () => {};
  mock.page = null;
  vi.stubGlobal("Node", FakeNode);
  vi.stubGlobal("Element", FakeNode);
  vi.stubGlobal("window", { innerHeight: 500 });
  vi.stubGlobal("requestAnimationFrame", (callback: FrameRequestCallback) => { callback(0); return 1; });
  vi.stubGlobal("document", {
    body: { appendChild: vi.fn() },
    getElementById: () => null,
    createElement: () => { const node = new FakeNode(); prepareModal(node); created.push(node); return node; },
    addEventListener: (type: string, listener: EventListener) => { if (type === "pointerdown") pointerListener = listener; },
    removeEventListener: (type: string, listener: EventListener) => { if (type === "pointerdown" && pointerListener === listener) pointerListener = null; },
  });
});

function image(): PageLayer {
  return { id: "image", type: "image", bbox: { x: 0, y: 0, w: 50, h: 50 }, typography: defaultTypography(), visible: true, opacity: 1 };
}
function open(layer: PageLayer): FakeNode {
  mock.page = { layers: [layer], _selectedLayerId: layer.id };
  const host = new FakeNode();
  const button = new FakeNode();
  button.dataset.action = "adjust";
  host.buttons = [button];
  buildImageSection(host as unknown as HTMLElement);
  button.listeners.get("click")?.({} as Event);
  return created[0];
}

describe("image inspector modal", () => {
  it("updates sidebar toggles when modal enables and resets adjustments", () => {
    const layer = image();
    mock.page = { layers: [layer], _selectedLayerId: layer.id };
    const host = new FakeNode();
    const openButton = new FakeNode();
    openButton.dataset.action = "color";
    host.buttons = [openButton];
    const color = new FakeNode();
    const curves = new FakeNode();
    color.setAttribute("aria-pressed", "false");
    curves.setAttribute("aria-pressed", "false");
    host.selectors.set('[data-action="toggle-color"]', color);
    host.selectors.set('[data-action="toggle-curves"]', curves);
    const slider = new FakeNode();
    slider.dataset.adjust = "temperature";
    slider.value = "20";
    const preset = new FakeNode();
    preset.dataset.preset = "fade";
    const reset = new FakeNode();
    prepareModal = (modal) => {
      modal.groups.set("[data-adjust]", [slider]);
      modal.groups.set("[data-preset]", [preset]);
      modal.selectors.set('[data-modal="reset"]', reset);
    };
    buildImageSection(host as unknown as HTMLElement);
    openButton.listeners.get("click")?.({} as Event);
    slider.listeners.get("input")?.({} as Event);
    expect(color.getAttribute("aria-pressed")).toBe("true");
    expect(color.innerHTML).toContain('data-lucide="eye"');
    preset.listeners.get("click")?.({} as Event);
    expect(curves.getAttribute("aria-pressed")).toBe("true");
    reset.listeners.get("click")?.({} as Event);
    expect(color.getAttribute("aria-pressed")).toBe("false");
    expect(curves.getAttribute("aria-pressed")).toBe("false");
    expect(color.innerHTML).toContain('data-lucide="eye-off"');
    expect(curves.innerHTML).toContain('data-lucide="eye-off"');
  });
  it("coalesces slider preview refreshes and targets the edited layer", () => {
    const frames: FrameRequestCallback[] = [];
    vi.stubGlobal("requestAnimationFrame", (callback: FrameRequestCallback) => { frames.push(callback); return frames.length; });
    const previewHost = new FakeNode();
    vi.stubGlobal("document", {
      body: { appendChild: vi.fn() },
      getElementById: () => previewHost,
      createElement: () => { const node = new FakeNode(); prepareModal(node); created.push(node); return node; },
      addEventListener: vi.fn(), removeEventListener: vi.fn(),
    });
    mock.thumbnails.mockClear();
    mock.scheduleRender.mockClear();
    mock.render.mockClear();
    const slider = new FakeNode();
    slider.dataset.adjust = "temperature";
    slider.value = "10";
    prepareModal = (modal) => { modal.groups.set("[data-adjust]", [slider]); };
    const layer = image();
    mock.page = { layers: [layer], _selectedLayerId: layer.id };
    const host = new FakeNode();
    const button = new FakeNode();
    button.dataset.action = "color";
    host.buttons = [button];
    buildImageSection(host as unknown as HTMLElement);
    button.listeners.get("click")?.({} as Event);
    slider.listeners.get("input")?.({} as Event);
    slider.listeners.get("input")?.({} as Event);
    expect(mock.scheduleRender).toHaveBeenCalledTimes(2);
    expect(mock.render).not.toHaveBeenCalled();
    slider.listeners.get("change")?.({} as Event);
    expect(mock.render).toHaveBeenCalledTimes(1);
    expect(frames).toHaveLength(1);
    expect(mock.thumbnails).not.toHaveBeenCalled();
    frames[0](0);
    expect(mock.thumbnails).toHaveBeenCalledExactlyOnceWith(previewHost, mock.page, layer.id);
  });

  it("syncs the current sidebar after rebuilding it while the modal stays open", () => {
    const layer = image();
    const slider = new FakeNode();
    slider.dataset.adjust = "temperature";
    slider.value = "10";
    prepareModal = (modal) => { modal.groups.set("[data-adjust]", [slider]); };
    mock.page = { layers: [layer], _selectedLayerId: layer.id };
    const oldHost = new FakeNode();
    const button = new FakeNode();
    button.dataset.action = "color";
    oldHost.buttons = [button];
    const oldToggle = new FakeNode();
    oldToggle.setAttribute("aria-pressed", "false");
    oldHost.selectors.set('[data-action="toggle-color"]', oldToggle);
    buildImageSection(oldHost as unknown as HTMLElement);
    button.listeners.get("click")?.({} as Event);
    const newHost = new FakeNode();
    const newToggle = new FakeNode();
    newToggle.setAttribute("aria-pressed", "false");
    newHost.selectors.set('[data-action="toggle-color"]', newToggle);
    buildImageSection(newHost as unknown as HTMLElement);
    slider.listeners.get("input")?.({} as Event);
    expect(newToggle.getAttribute("aria-pressed")).toBe("true");
    expect(oldToggle.getAttribute("aria-pressed")).toBe("false");
  });

  it("moves existing curve points instead of adding duplicate x values", () => {
    const layer = image();
    const graph = new FakeNode();
    const context = { clearRect: vi.fn(), beginPath: vi.fn(), moveTo: vi.fn(), lineTo: vi.fn(), stroke: vi.fn(), arc: vi.fn(), fill: vi.fn() };
    Object.assign(graph, {
      width: 255, height: 255,
      getContext: () => context,
      getBoundingClientRect: () => ({ left: 0, top: 0, width: 255, height: 255 }),
      setPointerCapture: vi.fn(),
    });
    prepareModal = (modal) => { modal.selectors.set(".image-curve", graph); };
    open(layer);
    const click = (x: number, y: number) => {
      graph.listeners.get("pointerdown")?.({ clientX: x, clientY: 255 - y, pointerId: 1 } as unknown as Event);
      graph.listeners.get("pointerup")?.({} as Event);
    };
    click(0, 200);
    click(255, 40);
    click(128, 128);
    click(128, 200);
    expect(layer.imageAdjustments!.curves.rgb).toEqual([{ x: 0, y: 200 }, { x: 128, y: 200 }, { x: 255, y: 40 }]);
    const doubleClick = (x: number, y: number) => {
      for (const detail of [1, 2]) {
        const event = { clientX: x, clientY: 255 - y, pointerId: 1, detail } as unknown as Event;
        graph.listeners.get("pointerdown")?.(event);
        graph.listeners.get("pointerup")?.(event);
        graph.listeners.get("click")?.(event);
      }
      graph.listeners.get("dblclick")?.({ clientX: x, clientY: 255 - y } as unknown as Event);
    };
    doubleClick(128, 100);
    expect(layer.imageAdjustments!.curves.rgb).toEqual([{ x: 0, y: 200 }, { x: 128, y: 100 }, { x: 255, y: 40 }]);
    doubleClick(128, 100);
    expect(layer.imageAdjustments!.curves.rgb).toEqual([{ x: 0, y: 200 }, { x: 255, y: 40 }]);
  });

  it("rebinds restored layers while preserving the curve tab and channel", () => {
    const slider = new FakeNode();
    slider.dataset.adjust = "temperature";
    const tab = new FakeNode();
    tab.dataset.tab = "curves";
    const channel = new FakeNode();
    channel.dataset.channel = "r";
    const preset = new FakeNode();
    preset.dataset.preset = "fade";
    prepareModal = (modal) => {
      modal.groups.set("[data-adjust]", [slider]);
      modal.groups.set("[data-tab]", [tab]);
      modal.groups.set("[data-channel]", [channel]);
      modal.groups.set("[data-preset]", [preset]);
    };
    const original = image();
    const modal = open(original);
    tab.listeners.get("click")?.({} as Event);
    channel.listeners.get("click")?.({} as Event);
    const undo = image();
    undo.imageAdjustments = defaultImageAdjustments();
    undo.imageAdjustments.curves.r[0].y = 42;
    mock.page!.layers = [undo];
    buildImageSection(new FakeNode() as unknown as HTMLElement);
    expect(modal.removed).toBe(false);
    expect(modal.innerHTML).toContain('data-tab="curves" class="active"');
    expect(modal.innerHTML).toContain('data-channel="r" class="active"');
    preset.listeners.get("click")?.({} as Event);
    expect(undo.imageAdjustments.curves.r[0].y).toBe(28);
    expect(original.imageAdjustments!.curves.r[0].y).toBe(0);
    const redo = image();
    redo.imageAdjustments = defaultImageAdjustments();
    redo.imageAdjustments.color.temperature = 35;
    mock.page!.layers = [redo];
    buildImageSection(new FakeNode() as unknown as HTMLElement);
    tab.dataset.tab = "color";
    tab.listeners.get("click")?.({} as Event);
    expect(modal.innerHTML).toContain('data-adjust="temperature" min="-100" max="100" value="35"');
    slider.value = "50";
    slider.listeners.get("input")?.({} as Event);
    expect(redo.imageAdjustments.color.temperature).toBe(50);
    expect(undo.imageAdjustments.color.temperature).toBe(0);
  });

  it("keeps the modal open on undo and redo toolbar pointer events", () => {
    const modal = open(image());
    for (const id of ["btn-undo", "btn-redo"]) {
      const target = new FakeNode();
      target.id = id;
      (pointerListener as EventListener | null)?.({ target } as unknown as Event);
      expect(modal.removed).toBe(false);
    }
  });

  it("closes when a different page has a layer with the same id", () => {
    const modal = open(image());
    const other = image();
    mock.page = { layers: [other], _selectedLayerId: other.id };
    buildImageSection(new FakeNode() as unknown as HTMLElement);
    expect(modal.removed).toBe(true);
  });

  it("commits blend mode changes from the shared dropdown", () => {
    const layer = image();
    mock.page = { layers: [layer], _selectedLayerId: layer.id };
    const host = new FakeNode();
    const select = new FakeNode();
    host.selectors.set("[data-blend-select]", select);
    mock.snapshot.mockClear();
    buildImageSection(host as unknown as HTMLElement);
    select.value = "multiply";
    select.listeners.get("change")?.({} as Event);
    expect(layer.blendMode).toBe("multiply");
    expect(mock.snapshot).toHaveBeenCalledOnce();
  });

  it("shows disabled properties without an image selection", () => {
    const host = new FakeNode();
    buildImageSection(host as unknown as HTMLElement);
    expect(host.innerHTML).toContain('data-field="x"');
    expect(host.innerHTML).toContain('aria-label="Blend mode" disabled');
    expect(host.innerHTML).not.toContain("Select an image layer");
  });

  it("closes on outside pointer without cancelling the event, but stays open inside", () => {
    const modal = open(image());
    const preventDefault = vi.fn();
    const stopPropagation = vi.fn();
    const dispatch = (target: FakeNode) => (pointerListener as EventListener | null)?.({ target, preventDefault, stopPropagation } as unknown as Event);
    dispatch(modal);
    expect(modal.removed).toBe(false);
    dispatch(new FakeNode());
    expect(modal.removed).toBe(true);
    expect(pointerListener).toBeNull();
    expect(preventDefault).not.toHaveBeenCalled();
    expect(stopPropagation).not.toHaveBeenCalled();
  });

  it("closes when the selected image changes", () => {
    const modal = open(image());
    mock.page!._selectedLayerId = null;
    buildImageSection(new FakeNode() as unknown as HTMLElement);
    expect(modal.removed).toBe(true);
    expect(pointerListener).toBeNull();
  });
});
