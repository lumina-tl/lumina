import { describe, expect, it, vi } from "vitest";
import type { PageLayer } from "../renderer/types";

vi.stubGlobal("document", {
  createElement: () => {
    let font = "";
    return {
      getContext: () => ({
        get font() {
          return font;
        },
        set font(value: string) {
          font = value;
        },
        measureText: (text: string) => {
          const fontSize = Number(font.match(/(\d+(?:\.\d+)?)px/)?.[1] ?? 10);
          return { width: text.length * fontSize };
        },
      }),
    };
  },
});

const { fitBoxToText } = await import("../renderer/lib/canvas/tools/text/box-fit");
const { defaultTypography } = await import("../renderer/types");

function layer(text: string): PageLayer {
  return {
    id: "test", type: "text-free", bbox: { x: 10, y: 20, w: 50, h: 20, rotation: 90 },
    source: text, typography: { ...defaultTypography(), fontSize: 10, align: "left" as const, verticalAlign: "top" as const },
    visible: true, opacity: 1,
  };
}

describe("fit box to text", () => {
  it("measures wrapped fragments and preserves selected wrap width", () => {
    const item = layer("hello world");
    item.bbox.w = 120;
    item.bbox.h = 60;
    item.wrapWidth = 60;
    expect(fitBoxToText(item)).toBe(true);
    expect(item.bbox.w).toBe(50);
    expect(item.bbox.h).toBe(20);
    expect(item.wrapWidth).toBe(60);
  });

  it("measures rich spans at their own font size", () => {
    const item = layer("ab cd");
    item.wrapWidth = 25;
    item.spans = [{ start: 0, end: 2, fontSize: 20 }];
    fitBoxToText(item);
    expect(item.bbox.w).toBe(40);
    expect(item.bbox.h).toBe(25);
  });

  it("keeps top-left anchor and ignores bbox rotation", () => {
    const item = layer("a");
    item.bbox.rotation = 90;
    fitBoxToText(item);
    expect(item.bbox.x).toBe(10);
    expect(item.bbox.y).toBe(20);
    expect(item.bbox.rotation).toBe(90);
  });

  it("uses typography rotation when preserving centered anchor", () => {
    const item = layer("a");
    item.typography.align = "center";
    item.typography.verticalAlign = "middle";
    item.typography.rotation = 90;
    fitBoxToText(item);
    expect(item.bbox.x).toBe(5);
    expect(item.bbox.y).toBe(40);
  });
});
