import type { Page } from "../../types";

const ids = new WeakMap<Page, string>();
let nextId = 1;

export function pageId(page: Page): string {
  let id = ids.get(page);
  if (!id) { id = `page-${nextId++}`; ids.set(page, id); }
  return id;
}
