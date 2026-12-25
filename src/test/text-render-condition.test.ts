import { describe, expect, it } from "vitest";
import { shouldRenderDialogueText } from "../renderer/lib/export/text-render-condition";
import type { Page } from "../renderer/types";

const page = (layers: Array<{ id: string; kind?: "generative-fill" }>, inpaintMasks: unknown[] = []) => ({ layers, inpaintMasks }) as unknown as Pick<Page, "layers" | "inpaintMasks">;

describe("dialogue text render condition", () => {
  it("uses persistent fill marker, not localized layer name", () => {
    expect(shouldRenderDialogueText(page([{ id: "fill", kind: "generative-fill" }]))).toBe(true);
    expect(shouldRenderDialogueText(page([{ id: "ordinary", }]))).toBe(false);
  });

  it("keeps per-region visibility for ordinary inpaint while fill overrides it", () => {
    const ordinary = page([], [{ id: "inpaint", kind: "inpaint" }]);
    expect(shouldRenderDialogueText(ordinary, false)).toBe(false);
    expect(shouldRenderDialogueText(ordinary, true)).toBe(true);
    const fill = page([], [{ id: "fill", kind: "generative-fill" }]);
    expect(shouldRenderDialogueText(fill, false)).toBe(true);
  });

  it("keeps ordinary inpaint page behavior per detection", () => {
    const ordinary = page([], [{ id: "inpaint", kind: "inpaint" }]);
    expect(shouldRenderDialogueText(ordinary)).toBe(true);
    expect(shouldRenderDialogueText(ordinary, false)).toBe(false);
    expect(shouldRenderDialogueText(ordinary, true)).toBe(true);
  });

  it("keeps legacy fill layers and inpaint masks recognized", () => {
    expect(shouldRenderDialogueText(page([{ id: "generative-fill-old-id" }]))).toBe(true);
    expect(shouldRenderDialogueText(page([{ id: "changed-name", kind: "generative-fill" }]))).toBe(true);
    expect(shouldRenderDialogueText(page([], [{ id: "inpaint", kind: "inpaint" }]))).toBe(true);
  });
});
