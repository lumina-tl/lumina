import { expect, it, vi } from "vitest";
import { scrollToSelectedMask } from "../renderer/lib/sidebar/mask-scroll";

it("scrolls only enough to show selected mask and leaves missing selections alone", () => {
  const row = { dataset: { maskId: "m" }, getBoundingClientRect: () => ({ top: 180, bottom: 220 }) };
  const query = vi.fn((selector: string) => selector.includes("[data-mask-id]") ? [row] : []);
  const list = { scrollTop: 10, clientTop: 0, clientHeight: 100, getBoundingClientRect: () => ({ top: 100 }), querySelectorAll: query } as unknown as HTMLElement;
  scrollToSelectedMask(list, "m");
  expect(query).toHaveBeenCalledWith(".layer-row[data-mask-id], .layer-row[data-cleanup-id]");
  expect(list.scrollTop).toBe(30);
  scrollToSelectedMask(list, "missing");
  expect(list.scrollTop).toBe(30);
});

it("finds cleanup rows using their actual data-cleanup-id markup", () => {
  const row = { dataset: { cleanupId: "cleanup" }, getBoundingClientRect: () => ({ top: 40, bottom: 70 }) };
  const list = { scrollTop: 80, clientTop: 0, clientHeight: 100, getBoundingClientRect: () => ({ top: 100 }), querySelectorAll: (selector: string) => selector.includes(".layer-row[data-cleanup-id]") ? [row] : [] } as unknown as HTMLElement;
  scrollToSelectedMask(list, "cleanup");
  expect(list.scrollTop).toBe(20);
});
