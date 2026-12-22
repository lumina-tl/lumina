import { beforeEach, describe, expect, it, vi } from "vitest";
import { defaultTypography, type PageLayer } from "../renderer/types";

const mock = vi.hoisted(() => ({ page: null as { layers: PageLayer[]; _selectedLayerId: string | null } | null, render: vi.fn() }));
vi.mock("../renderer/lib/state", () => ({ state: { getActivePage: () => mock.page } }));
vi.mock("../renderer/lib/canvas/index", () => ({ canvas: { render: mock.render } }));
vi.mock("../renderer/lib/history", () => ({ history: { snapshot: vi.fn() } }));
vi.mock("../renderer/lib/ui/icons", () => ({ createIcons: vi.fn() }));

import { buildImageSection } from "../renderer/lib/sidebar/image-section";

class FakeNode {
  className = "";
  id = "";
  dataset: Record<string, string> = {};
  innerHTML = "";
  removed = false;
  listeners = new Map<string, EventListener>();
  setAttribute() {}
  appendChild() {}
  remove() { this.removed = true; }
  contains(target: unknown) { return target === this; }
  addEventListener(type: string, listener: EventListener) { this.listeners.set(type, listener); }
  querySelector() { return null; }
  querySelectorAll(selector: string) { return selector === "[data-action]" ? this.buttons : []; }
  buttons: FakeNode[] = [];
}
let pointerListener: EventListener | null;
let created: FakeNode[];
beforeEach(() => {
  pointerListener = null;
  created = [];
  mock.page = null;
  vi.stubGlobal("Node", FakeNode);
  vi.stubGlobal("document", {
    body: { appendChild: vi.fn() },
    createElement: () => { const node = new FakeNode(); created.push(node); return node; },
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
  it("shows disabled properties without an image selection", () => {
    const host = new FakeNode();
    buildImageSection(host as unknown as HTMLElement);
    expect(host.innerHTML).toContain('data-field="x"');
    expect(host.innerHTML).toContain('data-field="blend" aria-label="Blend mode" disabled');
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
