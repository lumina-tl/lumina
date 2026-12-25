import { describe, expect, it } from "vitest";
import { shouldRenderDialogueText } from "../renderer/lib/export/text-render-condition";
import type { Page } from "../renderer/types";

const page = (layers: Array<{ id: string; kind?: "generative-fill" }>, inpaintMasks: unknown[] = []) => ({ layers, inpaintMasks }) as unknown as Pick<Page, "layers" | "inpaintMasks">;

describe("dialogue text render condition", () => {
  it("uses persistent fill marker, not localized layer name", () => {
    expect(shouldRenderDialogueText(page([{ id: "fill", kind: "generative-fill" }]))).toBe(true);
    expect(shouldRenderDialogueText(page([{ id: "ordinary", }]))).toBe(false);
  });

  it("keeps legacy fill layers and inpaint masks recognized", () => {
    expect(shouldRenderDialogueText(page([{ id: "generative-fill-old-id" }]))).toBe(true);
    expect(shouldRenderDialogueText(page([{ id: "changed-name", kind: "generative-fill" }]))).toBe(true);
    expect(shouldRenderDialogueText(page([], [{ id: "inpaint" }]))).toBe(true);
  });
});
