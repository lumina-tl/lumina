import { describe, expect, it } from "vitest";
import { maskDetectionIds, selectRelatedMask, sourceDetectionIds } from "../renderer/lib/mask-relations";
import type { InpaintMask, Page, TextDetection } from "../renderer/types";

const box = { x: 0, y: 0, w: 20, h: 20 };
const other = { x: 10, y: 0, w: 20, h: 20 };
const det = (id: string, bbox = box) => ({ id, bbox } as TextDetection);
const mask = (id: string, props: Partial<InpaintMask> = {}): InpaintMask => ({ id, bbox: box, imagePath: "", opacity: 1, visible: true, ...props });

describe("mask detection relationships", () => {
  it("requires a unique exact source and never uses overlap", () => {
    expect(sourceDetectionIds(box, [box, other], [det("a"), det("b", other)])).toEqual(["a"]);
    expect(sourceDetectionIds(box, [box], [det("a"), det("b")])).toEqual([]);
    expect(sourceDetectionIds(box, [box, box], [det("a")])).toEqual([]);
    expect(sourceDetectionIds(box, [box], [det("b", other)])).toEqual([]);
  });
  it("matches legacy sources only when unique", () => {
    expect(maskDetectionIds(mask("legacy", { sourceBox: box }), [det("a")])).toEqual(["a"]);
    expect(maskDetectionIds(mask("legacy", { sourceBox: box }), [det("a"), det("b")])).toEqual([]);
    expect(maskDetectionIds(mask("explicit", { sourceBox: box, detectionIds: [] }), [det("a")])).toEqual([]);
    expect(maskDetectionIds(mask("fill", { sourceBox: box, kind: "generative-fill" }), [det("a")])).toEqual([]);
  });
  it("selects latest matching multi-detection mask and clears unrelated selection", () => {
    const page = { textDetections: [det("a"), det("b", other)], inpaintMasks: [mask("old", { detectionIds: ["a"] }), mask("new", { detectionIds: ["a", "b"] })], _selectedMaskId: null } as Page;
    selectRelatedMask(page, 0);
    expect(page._selectedMaskId).toBe("new");
    selectRelatedMask(page, 1);
    expect(page._selectedMaskId).toBe("new");
    selectRelatedMask(page, null);
    expect(page._selectedMaskId).toBeNull();
  });
});
