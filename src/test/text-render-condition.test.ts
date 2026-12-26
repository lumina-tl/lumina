import { describe, expect, it } from "vitest";
import { shouldRenderDialogueText } from "../renderer/lib/export/text-render-condition";
import type { Page } from "../renderer/types";

const page = (layers: Array<{ id: string; kind?: "generative-fill"; bbox?: { x: number; y: number; w: number; h: number }; visible?: boolean; opacity?: number }>, inpaintMasks: unknown[] = []) => ({ layers, inpaintMasks }) as unknown as Pick<Page, "layers" | "inpaintMasks">;
const box = (x: number, y: number, w: number, h: number) => ({ x, y, w, h });

describe("dialogue text render condition", () => {
  it("shows only dialogue boxes covered by visible generative fill", () => {
    const fill = page([{ id: "fill", kind: "generative-fill", bbox: box(0, 0, 20, 20), visible: true, opacity: 1 }]);
    expect(shouldRenderDialogueText(fill, false, box(4, 4, 5, 5))).toBe(true);
    expect(shouldRenderDialogueText(fill, false, box(40, 40, 5, 5))).toBe(false);
    const hidden = page([{ id: "fill", kind: "generative-fill", bbox: box(0, 0, 20, 20), visible: false, opacity: 1 }]);
    expect(shouldRenderDialogueText(hidden, false, box(4, 4, 5, 5))).toBe(false);
    const transparent = page([{ id: "fill", kind: "generative-fill", bbox: box(0, 0, 20, 20), visible: true, opacity: 0 }]);
    expect(shouldRenderDialogueText(transparent, false, box(4, 4, 5, 5))).toBe(false);
  });

  it("uses persistent fill marker, not localized layer name", () => {
    expect(shouldRenderDialogueText(page([{ id: "ordinary" }]), false, box(0, 0, 1, 1))).toBe(false);
  });

  it("keeps per-region visibility for ordinary inpaint while fill overrides it", () => {
    const ordinary = page([], [{ id: "inpaint", kind: "inpaint" }]);
    expect(shouldRenderDialogueText(ordinary, false, box(0, 0, 5, 5))).toBe(false);
    expect(shouldRenderDialogueText(ordinary, true, box(0, 0, 5, 5))).toBe(true);
    const fill = page([], [{ id: "fill", kind: "generative-fill", bbox: box(10, 10, 20, 20), visible: true, opacity: 1 }]);
    expect(shouldRenderDialogueText(fill, false, box(12, 12, 5, 5))).toBe(true);
    expect(shouldRenderDialogueText(fill, false, box(50, 50, 5, 5))).toBe(false);
  });

  it("keeps ordinary inpaint page behavior per detection", () => {
    const ordinary = page([], [{ id: "inpaint", kind: "inpaint" }]);
    expect(shouldRenderDialogueText(ordinary, true, box(1, 1, 2, 2))).toBe(true);
    expect(shouldRenderDialogueText(ordinary, false, box(1, 1, 2, 2))).toBe(false);
  });

  it("requires most of a box to be covered by visible inpaint or fill", () => {
    const target = box(10, 10, 20, 20);
    const mask = (kind: "inpaint" | "generative-fill", bbox: ReturnType<typeof box>, selectionShapes?: Array<{ kind: "rect"; x: number; y: number; w: number; h: number }>) => ({ id: kind, kind, bbox, selectionShapes, visible: true, opacity: 1 });
    expect(shouldRenderDialogueText(page([], [mask("inpaint", box(10, 10, 12, 20))]), false, target)).toBe(true);
    expect(shouldRenderDialogueText(page([], [mask("inpaint", box(10, 10, 9, 20))]), false, target)).toBe(false);
    expect(shouldRenderDialogueText(page([], [mask("inpaint", box(10, 10, 20, 20), [{ kind: "rect", x: 10, y: 10, w: 9, h: 20 }])]), false, target)).toBe(false);
    expect(shouldRenderDialogueText(page([], [mask("generative-fill", box(10, 10, 12, 20))]), false, target)).toBe(true);
    expect(shouldRenderDialogueText(page([], [mask("generative-fill", box(10, 10, 9, 20))]), false, target)).toBe(false);
  });

  it("keeps legacy fill layers recognized when they cover most of a box", () => {
    expect(shouldRenderDialogueText(page([{ id: "generative-fill-old-id", bbox: box(0, 0, 10, 10), visible: true, opacity: 1 }]), false, box(1, 1, 2, 2))).toBe(true);
    expect(shouldRenderDialogueText(page([{ id: "changed-name", kind: "generative-fill", bbox: box(0, 0, 10, 10), visible: true, opacity: 1 }]), false, box(1, 1, 2, 2))).toBe(true);
    expect(shouldRenderDialogueText(page([], [{ id: "inpaint", kind: "inpaint" }]), true, box(1, 1, 2, 2))).toBe(true);
  });
});
