export function scrollToSelectedMask(content: HTMLElement, selectedId: string | null): void {
  if (!selectedId) return;
  const row = Array.from(content.querySelectorAll<HTMLElement>(".layer-row[data-mask-id], .layer-row[data-cleanup-id]"))
    .find((item) => item.dataset.maskId === selectedId || item.dataset.cleanupId === selectedId);
  if (!row) return;
  const bounds = row.getBoundingClientRect();
  const top = content.getBoundingClientRect().top + content.clientTop;
  if (bounds.top < top) content.scrollTop += bounds.top - top;
  else if (bounds.bottom > top + content.clientHeight)
    content.scrollTop += bounds.bottom - top - content.clientHeight;
}
