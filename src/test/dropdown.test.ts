import { describe, expect, it } from "vitest";
import { createDropdown, dropdownTriggerForTarget } from "../renderer/lib/ui/dropdown";

class ElementStub extends EventTarget {
  tagName: string;
  ownerDocument!: DocumentStub;
  parentElement: ElementStub | null = null;
  get isConnected(): boolean { return this === this.ownerDocument?.body || this === this.ownerDocument?.head || !!this.parentElement?.isConnected; }
  children: ElementStub[] = [];
  attributes = new Map<string, string>();
  dataset: Record<string, string> = {};
  style: Record<string, string> = {};
  textContent: string | null = "";
  id = "";
  className = "";
  classList = { contains: (name: string) => this.className.split(/\s+/).includes(name) };
  type = "";
  hidden = false;
  disabled = false;
  tabIndex = 0;
  title = "";
  isOpen = false;
  constructor(tag = "div") { super(); this.tagName = tag.toUpperCase(); }
  setAttribute(name: string, value: string) { this.attributes.set(name, value); if (name === "style") this.style = {}; }
  getAttribute(name: string) { return this.attributes.get(name) ?? null; }
  removeAttribute(name: string) { this.attributes.delete(name); }
  appendChild(child: ElementStub) { child.parentElement = this; this.children.push(child); return child; }
  insertAdjacentElement(_position: string, child: ElementStub) { this.parentElement!.appendChild(child); }
  replaceChildren(...children: ElementStub[]) { this.children = []; children.forEach((child) => this.appendChild(child)); }
  remove() { if (this.parentElement) this.parentElement.children = this.parentElement.children.filter((item) => item !== this); this.parentElement = null; }
  contains(item: unknown): boolean { return item === this || this.children.some((child) => child.contains(item)); }
  matches(selector: string) { return selector === ":disabled" ? this.disabled : selector === ":popover-open" && this.isOpen; }
  showPopover() { this.isOpen = true; }
  hidePopover() { this.isOpen = false; }
  getBoundingClientRect() { return { left: 10, top: 10, bottom: 30, width: 100, height: 50 }; }
  focus() {}
  scrollIntoView() {}
}
class ObserverStub {
  static current: ObserverStub;
  constructor(private callback: (records: MutationRecord[]) => void) { ObserverStub.current = this; }
  observe() {}
  disconnect() {}
  emit(target: ElementStub, removedNodes: ElementStub[] = []) { this.callback([{ target, removedNodes } as unknown as MutationRecord]); }
}
class DocumentStub extends EventTarget {
  head = new ElementStub("head");
  body = new ElementStub("body");
  defaultView = Object.assign(new EventTarget(), { innerWidth: 800, innerHeight: 600, Event, MutationObserver: ObserverStub, Element: ElementStub, HTMLSelectElement: SelectStub, HTMLOptionElement: OptionStub });
  createElement(tag: string) { const element = new ElementStub(tag); element.ownerDocument = this; return element; }
  getElementById(id: string): ElementStub | null {
    const find = (element: ElementStub): ElementStub | null => element.id === id ? element : element.children.map(find).find(Boolean) ?? null;
    return find(this.body);
  }
}
class OptionStub extends ElementStub {
  private _selected = false;
  get selected() { return this._selected; }
  set selected(value: boolean) { this._selected = value; if (value && this.parentElement instanceof SelectStub) this.parentElement.selectedIndex = this.parentElement.options.indexOf(this); }
  label: string;
  value: string;
  constructor(label: string) { super("option"); this.label = label; this.value = label; }
}
class SelectStub extends ElementStub {
  options: OptionStub[] = [];
  private _selectedIndex = 0;
  get selectedIndex() { return this._selectedIndex; }
  set selectedIndex(value: number) { this._selectedIndex = value; }
  get value() { return this.options[this.selectedIndex]?.value ?? ""; }
  set value(value: string) { this._selectedIndex = this.options.findIndex((option) => option.value === value); }
  multiple = false;
  size = 0;
  labels: ElementStub[] = [];
}
function setup() {
  const doc = new DocumentStub();
  const select = new SelectStub("select");
  select.ownerDocument = doc;
  select.options = [new OptionStub("One"), new OptionStub("Two"), new OptionStub("Three")];
  select.options.forEach((option) => select.appendChild(option));
  doc.body.appendChild(select);
  const api = createDropdown(select as unknown as HTMLSelectElement);
  const button = doc.body.children[1];
  const popup = doc.body.children[2];
  const key = (key: string) => { const event = new Event("keydown", { cancelable: true }); Object.defineProperty(event, "key", { value: key }); button.dispatchEvent(event); };
  return { doc, select, api, button, popup, key };
}

describe("shared dropdown", () => {
  it("identifies the owner of popup options without treating other controls as popup targets", () => {
    const { doc, button, popup, api } = setup();
    expect(dropdownTriggerForTarget(popup.children[0] as unknown as Element)).toBe(button);
    expect(dropdownTriggerForTarget(button as unknown as Element)).toBeNull();
    api.destroy();
    expect(dropdownTriggerForTarget(doc.body as unknown as Element)).toBeNull();
  });
  it("tracks programmatic selection, disabled state and dynamic options", () => {
    const { select, button, popup, api } = setup();
    select.selectedIndex = 1;
    expect(button.textContent).toBe("Two");
    expect(button.textContent).toBe("Two");
    select.options.push(new OptionStub("Four"));
    select.disabled = true;
    ObserverStub.current.emit(select);
    expect(button.disabled).toBe(true);
    expect(popup.children).toHaveLength(4);
    api.destroy();
  });
  it("supports keyboard selection, disabled options and native events", () => {
    const { select, button, popup, key, api } = setup();
    select.options[1].disabled = true;
    const events: string[] = [];
    select.addEventListener("input", () => events.push("input"));
    select.addEventListener("change", () => events.push("change"));
    key("ArrowDown");
    expect(button.getAttribute("aria-expanded")).toBe("true");
    expect(popup.isOpen).toBe(true);
    key("ArrowDown");
    key("Enter");
    expect(select.selectedIndex).toBe(2);
    expect(events).toEqual(["input", "change"]);
    expect(button.getAttribute("aria-expanded")).toBe("false");
    api.destroy();
  });
  it("selects by typing and supports immediate refresh", () => {
    const { select, button, key, api } = setup();
    select.options[2].label = "Updated";
    select.selectedIndex = 2;
    api.refresh();
    expect(button.textContent).toBe("Updated");
    key("o");
    key("Enter");
    expect(select.selectedIndex).toBe(0);
    api.destroy();
  });
  it("synchronizes native value and option selection without events", () => {
    const { select, button, api } = setup();
    select.value = "Three";
    expect(button.textContent).toBe("Three");
    select.options[1].selected = true;
    expect(button.textContent).toBe("Two");
    api.destroy();
  });
  it("cleans up detached controls and open popovers while retaining shared resources", () => {
    const { doc, select, button, popup, key, api } = setup();
    const other = new SelectStub("select");
    other.ownerDocument = doc;
    other.options = [new OptionStub("Other")];
    other.options.forEach((option) => other.appendChild(option));
    doc.body.appendChild(other);
    const second = createDropdown(other as unknown as HTMLSelectElement);
    expect(doc.head.children).toHaveLength(1);
    key(" ");
    expect(popup.isOpen).toBe(true);
    select.remove();
    button.remove();
    ObserverStub.current.emit(doc.body, [select, button]);
    expect(popup.isOpen).toBe(false);
    expect(doc.body.children).not.toContain(popup);
    expect(doc.head.children).toHaveLength(1);
    second.destroy();
    expect(doc.head.children).toHaveLength(0);
    api.destroy();
  });
  it("closes on escape and restores native attributes on cleanup", () => {
    const { doc, select, button, key, api } = setup();
    key(" ");
    key("Escape");
    expect(button.getAttribute("aria-expanded")).toBe("false");
    api.destroy();
    expect(doc.body.children).toEqual([select]);
    expect(select.getAttribute("aria-hidden")).toBeNull();
    expect(doc.head.children).toHaveLength(0);
    api.destroy();
  });
});
