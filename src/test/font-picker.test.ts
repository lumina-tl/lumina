import { beforeEach, describe, expect, it, vi } from "vitest";
import { internalFontName } from "../renderer/lib/utils/font-loader";

class FakeClassList {
  private set = new Set<string>();
  constructor(private el: FakeElement) {}
  add(...tokens: string[]) {
    for (const token of tokens) if (token) this.set.add(token);
    this.el._syncClassName();
  }
  remove(...tokens: string[]) {
    for (const token of tokens) this.set.delete(token);
    this.el._syncClassName();
  }
  toggle(token: string, force?: boolean): boolean {
    const next = force === undefined ? !this.set.has(token) : force;
    if (next) this.set.add(token);
    else this.set.delete(token);
    this.el._syncClassName();
    return next;
  }
  contains(token: string): boolean {
    return this.set.has(token);
  }
  setFromString(raw: string): void {
    this.set = new Set(raw.split(/\s+/).filter(Boolean));
  }
  toString(): string {
    return Array.from(this.set).join(" ");
  }
}

class FakeElement {
  id = "";
  type = "";
  placeholder = "";
  title = "";
  value = "";
  hidden = false;
  textContent = "";
  style: Record<string, string> = {};
  dataset: Record<string, string> = {};
  children: FakeElement[] = [];
  parentElement: FakeElement | null = null;
  classList: FakeClassList;
  private _className = "";
  private listeners = new Map<string, Array<(e: Record<string, unknown>) => void>>();

  constructor(public tagName: string) {
    this.classList = new FakeClassList(this);
  }

  get className(): string {
    return this._className;
  }
  set className(val: string) {
    this._className = val;
    this.classList.setFromString(val);
  }
  _syncClassName(): void {
    this._className = this.classList.toString();
  }
  set innerHTML(_val: string) {
    this.children = [];
  }
  appendChild(child: FakeElement): FakeElement {
    child.parentElement = this;
    this.children.push(child);
    return child;
  }
  addEventListener(event: string, fn: (e: Record<string, unknown>) => void): void {
    const list = this.listeners.get(event) ?? [];
    list.push(fn);
    this.listeners.set(event, list);
  }
  dispatchEvent(event: string, payload: Record<string, unknown> = {}): void {
    for (const fn of this.listeners.get(event) ?? []) {
      fn({ target: this, preventDefault() {}, stopPropagation() {}, ...payload });
    }
  }
  click(): void {
    this.dispatchEvent("click");
  }
  focus(): void {}
  contains(node: FakeElement): boolean {
    if (node === this) return true;
    return this.children.some((child) => child.contains(node));
  }
  closest(selector: string): FakeElement | null {
    const cls = selector.startsWith(".") ? selector.slice(1) : "";
    if (cls && this.classList.contains(cls)) return this;
    return this.parentElement?.closest(selector) ?? null;
  }
  getBoundingClientRect() {
    return { left: 0, top: 0, right: 200, bottom: 200, width: 200, height: 200 };
  }
  querySelectorAll(selector: string): FakeElement[] {
    const cls = selector.startsWith(".") ? selector.slice(1) : "";
    const out: FakeElement[] = [];
    const walk = (el: FakeElement) => {
      for (const child of el.children) {
        if (cls && child.classList.contains(cls)) out.push(child);
        walk(child);
      }
    };
    walk(this);
    return out;
  }
  querySelector(selector: string): FakeElement | null {
    return this.querySelectorAll(selector)[0] ?? null;
  }
}

const { memoryStore, mockState } = vi.hoisted(() => ({
  memoryStore: new Map<string, string>(),
  mockState: {
    fontList: [] as Array<{ family: string; path: string; weight: number; italic: boolean }>,
  },
}));

vi.stubGlobal("document", {
  createElement: (tag: string) => new FakeElement(tag),
  addEventListener: vi.fn(),
  removeEventListener: vi.fn(),
  body: { style: {} },
});
vi.stubGlobal("window", { innerWidth: 1280, innerHeight: 800 });

vi.mock("../renderer/lib/storage", () => ({
  getItem: (key: string) => memoryStore.get(key) ?? null,
  setItem: (key: string, value: string) => {
    memoryStore.set(key, value);
  },
}));
vi.mock("../renderer/lib/state", () => ({ state: mockState }));
vi.mock("../renderer/lib/i18n", () => ({ t: (key: string) => key }));
vi.mock("../renderer/lib/ui/icons", () => ({ createIcons: vi.fn() }));
vi.mock("../renderer/lib/font-market/modal", () => ({
  fontMarketModal: { open: vi.fn() },
}));
vi.mock("../renderer/lib/sidebar/type-section/effects", () => ({
  closeEffectsPopovers: vi.fn(),
}));

const { createFontPicker } = await import(
  "../renderer/lib/sidebar/type-section/font-picker"
);

beforeEach(() => {
  memoryStore.clear();
  mockState.fontList = [
    { family: "Arial", path: "/fonts/arial.ttf", weight: 400, italic: false },
    { family: "Comic Neue", path: "/fonts/comic.ttf", weight: 400, italic: false },
    { family: "Wild Words", path: "/fonts/wild.ttf", weight: 400, italic: false },
  ];
});

describe("font picker", () => {
  it("selects the first visible matching font when pressing Enter in search", () => {
    const apply = vi.fn();
    const wrap = createFontPicker({ apply }).fontSelect() as unknown as FakeElement;
    const trigger = wrap.querySelector(".font-picker-trigger")!;
    const search = wrap.querySelector(".font-picker-search")!;

    trigger.click();
    search.value = "comic";
    search.dispatchEvent("input");
    search.dispatchEvent("keydown", { key: "Enter" });

    expect(apply).toHaveBeenCalledWith({
      fontFamily: internalFontName("Comic Neue"),
    });
  });

  it("hides section headers and duplicate recent rows while filtering", () => {
    memoryStore.set(
      "lumina:recentFonts",
      JSON.stringify([internalFontName("Wild Words")]),
    );
    const wrap = createFontPicker({ apply: vi.fn() }).fontSelect() as unknown as FakeElement;
    const trigger = wrap.querySelector(".font-picker-trigger")!;
    const search = wrap.querySelector(".font-picker-search")!;
    const list = wrap.querySelector(".font-picker-list")!;

    trigger.click();
    search.value = "wild";
    search.dispatchEvent("input");

    const visibleHeads = list
      .querySelectorAll(".font-picker-head")
      .filter((el) => !el.hidden);
    const visibleItems = list
      .querySelectorAll(".font-picker-item")
      .filter((el) => !el.hidden)
      .map((el) => el.dataset.value);

    expect(visibleHeads).toHaveLength(0);
    expect(visibleItems).toEqual(["", internalFontName("Wild Words")]);

    search.value = "";
    search.dispatchEvent("input");
    expect(
      list.querySelectorAll(".font-picker-head").filter((el) => !el.hidden),
    ).toHaveLength(2);
  });

  it("refreshes recent and newly installed fonts when reopened", () => {
    const apply = vi.fn();
    const wrap = createFontPicker({ apply }).fontSelect() as unknown as FakeElement;
    const trigger = wrap.querySelector(".font-picker-trigger")!;
    const list = wrap.querySelector(".font-picker-list")!;

    trigger.click();
    const wildButton = list
      .querySelectorAll(".font-picker-item")
      .find((el) => el.dataset.value === internalFontName("Wild Words"))!;
    wildButton.click();

    mockState.fontList.push({
      family: "Anime Ace",
      path: "/fonts/anime-ace.ttf",
      weight: 400,
      italic: false,
    });

    trigger.click();
    const items = list.querySelectorAll(".font-picker-item");
    expect(items.some((el) => el.dataset.value === internalFontName("Anime Ace"))).toBe(true);
    expect(items.some((el) => el.dataset.section === "recent" && el.dataset.value === internalFontName("Wild Words"))).toBe(true);
  });
});
