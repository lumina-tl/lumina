import { describe, expect, it, vi } from "vitest";
import { defaultTypography, type PageLayer } from "../renderer/types";
vi.stubGlobal("document", { createElement: () => ({ getContext: () => ({ measureText: (text: string) => ({ width: text.length * 8 }) }) }) });
const { layoutText, invalidateLayout } = await import("../renderer/lib/canvas/tools/text/layout");
const { selectPreset } = await import("../renderer/lib/canvas/tools/text/font-fit");
const measure = (text: string) => text.length * 8;
const base = { boxWidth: 100, boxHeight: 100, typography: defaultTypography(), fixedSize: 10 } as const;

describe("version 2 text layout", () => {
  it("keeps explicit breaks and repeated spaces", () => {
    const result = layoutText({ ...base, text: "aa  bb\ncc", spans: [{ start: 4, end: 6, fontWeight: 700 }] }, measure);
    expect(result.lines).toEqual(["aa  bb", "cc"]);
  });

  it("does not split words until minimum size", () => {
    const result = layoutText({ ...base, text: "alpha beta gamma", boxWidth: 70 }, measure);
    expect(result.lines).toEqual(["alpha", "beta", "gamma"]);
  });

  it("splits an oversized word at minimum size and reports forced minimum", () => {
    const result = layoutText({ ...base, text: "abcdefghij", boxWidth: 25, fixedSize: null }, measure);
    expect(result.fontSize).toBe(selectPreset(25, 100, 10).minFont);
    expect(result.lines.length).toBeGreaterThan(1);
    expect(result.fitStatus).toBe("forced-minimum");
  });

  it("keeps span offsets correct when wrap consumes one of repeated separators", () => {
    const text = "aa  bb";
    const seen: Array<{ char: string; weight: number }> = [];
    const measureStyled = (value: string, _size: number, typo: ReturnType<typeof defaultTypography>) => {
      for (const char of value) seen.push({ char, weight: typo.fontWeight });
      return value.length * 8;
    };
    const result = layoutText({ ...base, text, boxWidth: 38, spans: [{ start: 4, end: 6, fontWeight: 700 }] }, measureStyled);
    expect(result.lines.join("\n")).toBe("aa\n bb");
    let textOffset = 0;
    const mapped: Array<{ rendered: string; source: string }> = [];
    for (const line of result.lines) {
      mapped.push({ rendered: line, source: text.slice(textOffset, textOffset + line.length) });
      textOffset += line.length + 1;
    }
    expect(mapped).toEqual([{ rendered: "aa", source: "aa" }, { rendered: " bb", source: " bb" }]);
    expect(seen.some((entry) => entry.char === "b" && entry.weight === 700)).toBe(true);
  });

  it("keeps rich-text block height within available box when fit exists", () => {
    const result = layoutText({ ...base, text: "one two three four", boxWidth: 65, boxHeight: 80, spans: [{ start: 0, end: 18, fontSize: 10 }] }, measure);
    expect(result.lines.length * result.fontSize * 1.25).toBeLessThanOrEqual(80 * 0.76);
  });

  it("clears stale lines and resets auto size on text/font invalidation", () => {
    const layer: PageLayer = { id: "auto", type: "text-free", bbox: { x: 0, y: 0, w: 50, h: 40 }, typography: { ...defaultTypography(), fontSize: 24 }, visible: true, opacity: 1, autoFit: true, layoutLines: ["stale"] };
    invalidateLayout(layer);
    expect(layer.layoutVersion).toBe(2);
    expect(layer.layoutLines).toBeUndefined();
    expect(layer.typography.fontSize).toBeNull();
  });

  it("invalidates stale lines when font size changes through setLayerFontSize", async () => {
    const { setLayerFontSize } = await import("../renderer/lib/canvas/tools/text/font-fit");
    const layer: PageLayer = { id: "font", type: "text-free", bbox: { x: 0, y: 0, w: 50, h: 40 }, typography: { ...defaultTypography(), fontSize: 12 }, visible: true, opacity: 1, autoFit: false, layoutVersion: 2, layoutLines: ["stale"] };
    setLayerFontSize(layer, 18);
    expect(layer.layoutLines).toBeUndefined();
    expect(layer.typography.fontSize).toBe(18);
    expect(layer.autoFit).toBe(false);
  });

  it("preserves manual size while invalidating stale layout lines", () => {
    const layer: PageLayer = { id: "x", type: "text-free", bbox: { x: 0, y: 0, w: 50, h: 40 }, typography: { ...defaultTypography(), fontSize: 12 }, visible: true, opacity: 1, autoFit: false, layoutLines: ["old"] };
    invalidateLayout(layer);
    expect(layer.layoutVersion).toBe(2);
    expect(layer.layoutLines).toBeUndefined();
    expect(layer.typography.fontSize).toBe(12);
  });

  it("keeps the legacy fitter output for unversioned layers", async () => {
    const { fitTextToBox, wordWrap } = await import("../renderer/lib/canvas/tools/text/font-fit");
    const text = "alpha beta\ngamma";
    const typo = defaultTypography();
    const layer: PageLayer = {
      id: "legacy", type: "text-free", bbox: { x: 0, y: 0, w: 100, h: 80 },
      typography: typo, visible: true, opacity: 1,
    };
    expect(layer.layoutVersion).toBeUndefined();
    const fit = fitTextToBox(text, layer.bbox.w, layer.bbox.h, typo);
    expect(fit).toMatchObject({ fontSize: 17, wrappedText: "alpha\nbeta\ngamma", variant: "horizontal" });
    expect(wordWrap(text, fit.fontSize, typo, 76)).toEqual(["alpha", "beta", "gamma"]);
  });

  it("returns explicit hard-break lines", () => {
    expect(layoutText({ ...base, text: "first\nsecond" }, measure).lines).toEqual(["first", "second"]);
  });

  describe("rounded bubble layout", () => {
    const bubble = { ...base, fixedSize: null, usesBubbleWrap: true };
    it.each([
      ["single word", "hello"],
      ["two words", "hello world"],
      ["long sentence", "a long sentence with enough words to make several balanced lines"],
      ["orphan case", "one two three four five six seven"],
      ["explicit newlines", "first line\nsecond line"],
      ["tall box", "one two three four five six", 60, 140],
      ["wide box", "one two three four five six", 180, 60],
    ])("fits %s", (_name, text, width = 100, height = 100) => {
      const result = layoutText({ ...bubble, text: String(text), boxWidth: Number(width), boxHeight: Number(height) }, measure);
      expect(result.lines.length).toBeGreaterThan(0);
      expect(result.lines.every((line) => measure(line) <= Number(width) * 0.9)).toBe(true);
    });

    it("keeps explicit newline boundaries while optimizing other breaks", () => {
      const result = layoutText({ ...bubble, text: "alpha beta\ngamma delta" }, measure);
      expect(result.lines.join("\n")).toContain("\ngamma");
      expect(result.lines.join("\n").split("\n").filter((line) => line.includes("alpha") || line.includes("beta")).length).toBeGreaterThan(0);
    });

    it("preserves rich span source offsets across repeated spaces and breaks", () => {
      const text = "aa  bb cc";
      const seen: Array<{ char: string; weight: number }> = [];
      const measureStyled = (value: string, _size: number, typo: ReturnType<typeof defaultTypography>) => {
        for (const char of value) seen.push({ char, weight: typo.fontWeight });
        return value.length * 8;
      };
      const result = layoutText({ ...bubble, text, boxWidth: 70, spans: [{ start: 4, end: 6, fontWeight: 700 }] }, measureStyled);
      let textOffset = 0;
      for (const line of result.lines) {
        expect(text.slice(textOffset, textOffset + line.length)).toBe(line);
        textOffset += line.length + 1;
      }
      expect(seen.some((entry) => entry.char === "b" && entry.weight === 700)).toBe(true);
    });

    it("never searches below 90% of size cap", () => {
      const result = layoutText({ ...bubble, text: "one two three four five six seven eight nine ten", boxWidth: 100, boxHeight: 100 }, measure);
      const cap = layoutText({ ...bubble, usesBubbleWrap: false, text: "one two three four five six seven eight nine ten", boxWidth: 100, boxHeight: 100 }, measure).fontSize;
      expect(result.fontSize).toBeGreaterThanOrEqual(Math.floor(cap * 0.9));
    });
  });
});
