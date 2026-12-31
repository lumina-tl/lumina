import { describe, expect, it, vi } from "vitest";

vi.stubGlobal("document", { addEventListener: () => {}, createElement: () => ({ getContext: () => ({ measureText: () => ({ width: 8 }) }) }) });

const mock = vi.hoisted(() => ({ undo: vi.fn(), redo: vi.fn() }));
vi.mock("../renderer/lib/storage", () => ({ getItem: () => null, setItem: () => {}, removeItem: () => {} }));
vi.mock("../renderer/lib/i18n", () => ({ onLanguageChange: () => () => {}, t: (key: string) => key }));
vi.mock("../renderer/lib/history", () => ({ history: mock }));
vi.mock("../renderer/lib/ui/tools", () => ({ tools: {} }));
vi.mock("../renderer/lib/canvas/index", () => ({ canvas: {} }));
vi.mock("../renderer/lib/canvas/tools/text/perspective-editor", () => ({ beginPerspectiveEdit: vi.fn() }));
vi.mock("../renderer/lib/project", () => ({ project: {} }));
vi.mock("../renderer/lib/state", () => ({ state: {} }));
vi.mock("../renderer/lib/canvas/tools/paint/mask-edit", () => ({ exitMaskEditMode: vi.fn() }));
vi.mock("../renderer/lib/export", () => ({}));

const { shortcuts } = await import("../renderer/lib/shortcuts");

describe("image adjustment shortcuts", () => {
  it("handles configured undo and redo on modal sliders without intercepting other inputs", () => {
    let keydown: (event: KeyboardEvent) => void = () => {};
    vi.stubGlobal("document", { addEventListener: (type: string, listener: (event: KeyboardEvent) => void) => { if (type === "keydown") keydown = listener; } });
    class Input {
      tagName = "INPUT";
      type = "range";
      isContentEditable = false;
      inModal = true;
      closest() { return this.inModal ? {} : null; }
    }
    vi.stubGlobal("HTMLInputElement", Input);
    shortcuts._custom = { undo: "Ctrl+U", redo: "Ctrl+R" };
    shortcuts.bindGlobal();
    const target = new Input();
    const preventDefault = vi.fn();
    const dispatch = (key: string) => keydown({ target, key, ctrlKey: true, preventDefault } as unknown as KeyboardEvent);
    dispatch("u");
    dispatch("r");
    expect(mock.undo).toHaveBeenCalledOnce();
    expect(mock.redo).toHaveBeenCalledOnce();
    expect(preventDefault).toHaveBeenCalledTimes(2);
    target.inModal = false;
    dispatch("u");
    target.inModal = true;
    target.type = "text";
    dispatch("r");
    expect(mock.undo).toHaveBeenCalledOnce();
    expect(mock.redo).toHaveBeenCalledOnce();
    shortcuts._custom = {};
  });
});
