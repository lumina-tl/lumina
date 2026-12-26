import { afterEach, describe, expect, it, vi } from "vitest";
import { installManualEditingGuard } from "../renderer/lib/mcp/manual-lock";

class FakeElement extends EventTarget {
  constructor(private selectors: string[] = []) { super(); }
  closest(selector: string): FakeElement | null {
    return selector.split(", ").some((part) => this.selectors.includes(part)) ? this : null;
  }
}

function setup() {
  const windowTarget = new EventTarget();
  vi.stubGlobal("window", windowTarget);
  vi.stubGlobal("Element", FakeElement);
  let active = true;
  installManualEditingGuard(() => active);
  function send(type: string, target: FakeElement, properties: Record<string, unknown> = {}) {
    const event = new Event(type, { cancelable: true });
    Object.defineProperty(event, "target", { value: target });
    Object.assign(event, properties);
    windowTarget.dispatchEvent(event);
    return event.defaultPrevented;
  }
  return { send, windowTarget, unlock: () => { active = false; } };
}

afterEach(() => vi.unstubAllGlobals());

describe("MCP manual editing guard", () => {
  it("blocks editing, shortcuts, clipboard and drag, then unlocks", () => {
    const { send, unlock } = setup();
    const editor = new FakeElement();
    for (const type of ["click", "keydown", "paste", "drop", "beforeinput", "change"]) {
      expect(send(type, editor)).toBe(true);
    }
    unlock();
    expect(send("click", editor)).toBe(false);
    expect(send("keydown", editor)).toBe(false);
  });

  it("blocks panel and context menu input and editing shortcuts", () => {
    const { send } = setup();
    const panel = new FakeElement(["#sidebar"]);
    expect(send("mousedown", panel)).toBe(true);
    expect(send("contextmenu", panel)).toBe(true);
    expect(send("keydown", panel, { key: "z", ctrlKey: true })).toBe(true);
    expect(send("keydown", panel, { key: "Tab" })).toBe(false);
  });

  it("pans with middle drag without passing canvas editing events", () => {
    const { send, windowTarget } = setup();
    const canvas = new FakeElement(["#canvas-container"]);
    const motions: unknown[] = [];
    windowTarget.addEventListener("mcp-manual-pan", (event) => motions.push((event as CustomEvent).detail));
    expect(send("mousedown", canvas, { button: 1, clientX: 10, clientY: 20 })).toBe(true);
    expect(send("mousemove", canvas, { clientX: 14, clientY: 18 })).toBe(true);
    expect(motions).toEqual([{ dx: 4, dy: -2 }]);
    send("mouseup", canvas);
    send("mousemove", canvas, { clientX: 20, clientY: 20 });
    expect(motions).toHaveLength(1);
  });

  it("permits Stop, zoom, scrollbar and page navigation but not page deletion or reorder", () => {
    const { send } = setup();
    for (const selector of ["#mcp-session-stop", "#btn-zoom-in", "#btn-zoom-out", "#btn-zoom-fit", ".canvas-scrollbar", "#page-strip-items .page-thumb"]) {
      expect(send("click", new FakeElement([selector]))).toBe(false);
    }
    expect(send("click", new FakeElement(["#zoom-controls", "#btn-before-after"]))).toBe(true);
    const deletion = new FakeElement(["#page-strip-items .page-thumb", ".page-del-btn"]);
    expect(send("click", deletion)).toBe(true);
    expect(send("dragstart", new FakeElement(["#page-strip-items .page-thumb"]))).toBe(true);
    expect(send("wheel", new FakeElement(["#canvas-container"]))).toBe(false);
  });
});
