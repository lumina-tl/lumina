export function reorderPage<T>(pages: T[], fromIdx: number, toIdx: number): boolean {
  if (
    fromIdx === toIdx ||
    fromIdx < 0 ||
    fromIdx >= pages.length ||
    toIdx < 0 ||
    toIdx >= pages.length
  ) {
    return false;
  }
  pages.splice(toIdx, 0, pages.splice(fromIdx, 1)[0]);
  return true;
}
