import { expect, it } from "vitest";
import type { Page } from "../renderer/types";
import { intersectCrop, pipelineCrop } from "../renderer/lib/pipeline/crop-geometry";

it("rounds fractional crop outward and clips boxes to image bounds", () => {
  const page = { naturalWidth: 100, naturalHeight: 80, crop: { x: 10.7, y: -2, w: 100, h: 22.4 } } as Page;
  expect(pipelineCrop(page)).toEqual({ x: 10, y: 0, w: 90, h: 21 });
  expect(intersectCrop(page, { x: 5, y: 10, w: 10, h: 20 })).toEqual({ x: 10, y: 10, w: 5, h: 11 });
  expect(intersectCrop(page, { x: 0, y: 0, w: 10, h: 10 })).toBeNull();
});

it.each([{ x: 100, y: 0, w: 1, h: 2 }, { x: 0, y: 0, w: 0, h: 2 }, { x: NaN, y: 0, w: 2, h: 2 }])("rejects invalid or empty crop", (crop) => {
  expect(() => pipelineCrop({ naturalWidth: 100, naturalHeight: 80, crop } as Page)).toThrow("Invalid page crop");
});
