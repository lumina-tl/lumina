import type { Page } from "../../../../types";
import * as i18n from "../../../i18n";
import { ui } from "../../../ui";
import { canvas } from "../../index";
import { markSourcesDirty, recompositeCleanupRegion } from "../../render";
import { compositeRegion, ensureCleanupCanvas, ensureCleanupMask, paintSettings, stageToImg } from "./shared";
import { requireCleanup } from "./guard";
import { commitStrokeTracked } from "./commit";
import { updateCursor } from "./cursor";

let source: { x: number; y: number; page: Page } | null = null;

export function cloneStampSourceSet(): boolean {
  return source !== null;
}

export function setCloneStampSource(point: { x: number; y: number }, page: Page): void {
  source = { ...point, page };
  const hint = document.querySelector<HTMLElement>(".paint-opt-clone-hint");
  if (hint) hint.textContent = i18n.t("paint.cloneSourceSet");
}

export function handleCloneStampStroke(page: Page, start: { x: number; y: number }): void {
  if (!source || source.page !== page) {
    ui.toast(i18n.t("paint.cloneSetSourceFirst"), "info");
    return;
  }
  if (!requireCleanup(page)) return;
  const selectedMask = page.inpaintMasks.find((mask) => mask.id === page._selectedMaskId);
  if (selectedMask) {
    ui.toast(i18n.t("paint.cloneCleanupOnly"), "info");
    return;
  }
  ensureCleanupMask(page);
  const target = ensureCleanupCanvas(page);
  if (!target) return;

  const settings = { ...paintSettings() };
  const offset = { x: source.x - start.x, y: source.y - start.y };
  const stamp = Math.max(1, settings.size * 0.2);
  const radius = settings.size / 2;
  let previous = start;
  let changed = false;

  const dab = (point: { x: number; y: number }) => {
    const x = Math.round(point.x - radius);
    const y = Math.round(point.y - radius);
    const w = Math.max(1, Math.ceil(settings.size));
    const sx = Math.round(point.x + offset.x - radius);
    const sy = Math.round(point.y + offset.y - radius);
    if (sx < 0 || sy < 0 || sx + w > page.naturalWidth || sy + w > page.naturalHeight) return;
    const sample = compositeRegion(source!.page, sx, sy, w, w);
    const ctx = target.getContext("2d");
    if (!ctx) return;
    ctx.save();
    ctx.globalAlpha = settings.opacity;
    ctx.beginPath();
    ctx.arc(point.x, point.y, radius, 0, Math.PI * 2);
    ctx.clip();
    ctx.drawImage(sample, x, y, w, w);
    ctx.restore();
    changed = true;
  };

  dab(start);
  const dirty = { x: start.x - radius, y: start.y - radius, w: settings.size, h: settings.size };
  markSourcesDirty([target]);
  recompositeCleanupRegion(page, dirty);
  canvas.render();
  const getXY = (ev: MouseEvent | TouchEvent) => {
    const touch = (ev as TouchEvent).touches || (ev as TouchEvent).changedTouches;
    return touch?.length ? { x: touch[0].clientX, y: touch[0].clientY } : { x: (ev as MouseEvent).clientX, y: (ev as MouseEvent).clientY };
  };
  const onMove = (ev: MouseEvent | TouchEvent) => {
    const rect = canvas.getStage()!.container().getBoundingClientRect();
    const xy = getXY(ev);
    const point = stageToImg(xy.x - rect.left, xy.y - rect.top);
    const distance = Math.hypot(point.x - previous.x, point.y - previous.y);
    const steps = Math.max(1, Math.ceil(distance / stamp));
    for (let i = 1; i <= steps; i++) {
      const t = i / steps;
      const p = { x: previous.x + (point.x - previous.x) * t, y: previous.y + (point.y - previous.y) * t };
      dab(p);
      dirty.x = Math.min(dirty.x, p.x - radius);
      dirty.y = Math.min(dirty.y, p.y - radius);
      dirty.w = Math.max(dirty.w, p.x + radius - dirty.x);
      dirty.h = Math.max(dirty.h, p.y + radius - dirty.y);
    }
    previous = point;
    updateCursor(xy.x - rect.left, xy.y - rect.top);
    recompositeCleanupRegion(page, dirty);
    canvas.scheduleRender();
  };
  const onUp = () => {
    window.removeEventListener("mousemove", onMove);
    window.removeEventListener("mouseup", onUp);
    window.removeEventListener("touchmove", onMove);
    window.removeEventListener("touchend", onUp);
    void commitStrokeTracked(page, changed);
  };
  window.addEventListener("mousemove", onMove);
  window.addEventListener("mouseup", onUp);
  window.addEventListener("touchmove", onMove);
  window.addEventListener("touchend", onUp);
}
