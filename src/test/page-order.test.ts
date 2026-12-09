import { describe, expect, it } from "vitest";
import { reorderPage } from "../renderer/lib/canvas/page-order";

describe("page ordering", () => {
  it("moves pages in either direction without changing their identities", () => {
    const pages = ["a", "b", "c"];
    expect(reorderPage(pages, 0, 2)).toBe(true);
    expect(pages).toEqual(["b", "c", "a"]);
    expect(reorderPage(pages, 2, 0)).toBe(true);
    expect(pages).toEqual(["a", "b", "c"]);
  });

  it("leaves page order unchanged for no-op or invalid indices", () => {
    const pages = ["a", "b", "c"];
    for (const [from, to] of [[1, 1], [-1, 0], [0, 3], [3, 0]]) {
      expect(reorderPage(pages, from, to)).toBe(false);
      expect(pages).toEqual(["a", "b", "c"]);
    }
  });
});
