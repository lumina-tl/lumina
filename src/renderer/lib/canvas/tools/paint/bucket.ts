/** Bucket fill — flood-fills cleanup layer or active inpaint mask against composite. */
import type { InpaintMask, Page } from "../../../../types";
import { canvas } from "../../index";
import { state } from "../../../state";
import { history } from "../../../history";
import { sidebar } from "../../../sidebar";
import { ui } from "../../../ui";
import { log } from "../../../logger";
import * as i18n from "../../../i18n";
import {
  blitCleanupIntoComposite,
  invalidateComposite,
  recompositeInpaintRegion,
} from "../../render";
import {
  compositeRegion,
  ensureCleanupMask,
  ensureCleanupCanvas,
  paintSettings,
} from "./shared";
import { applyBucket, clearSprite, computeFillMask, hexToRgb } from "./strokes";
import { requireCleanup } from "./guard";
import { commitStrokeTracked } from "./commit";
import { getEditingMask } from "./mask-edit";

async function handleSelectedMaskBucket(
  page: Page,
  mask: InpaintMask,
  img: { x: number; y: number },
): Promise<void> {
  const bx = Math.round(mask.bbox.x);
  const by = Math.round(mask.bbox.y);
  const bw = Math.round(mask.bbox.w);
  const bh = Math.round(mask.bbox.h);
  const localX = Math.floor(img.x - bx);
  const localY = Math.floor(img.y - by);
  if (localX < 0 || localY < 0 || localX >= bw || localY >= bh) return;

  const originalImage = mask.image;
  const originalPath = mask.imagePath;
  let source = originalImage;
  if (!source) {
    source = await new Promise<HTMLImageElement>((resolve, reject) => {
      const image = new Image();
      image.onload = () => resolve(image);
      image.onerror = () => reject(new Error("Could not load selected mask"));
      let path = mask.imagePath.replace(/\\/g, "/");
      if (!path.startsWith("/")) path = "/" + path;
      image.src =
        "file://" + encodeURI(path).replace(/#/g, "%23").replace(/\?/g, "%3F");
    });
  }
  if (state.getActivePage() !== page) return;

  const w =
    source instanceof HTMLImageElement ? source.naturalWidth : source.width;
  const h =
    source instanceof HTMLImageElement ? source.naturalHeight : source.height;
  if (!w || !h) return;

  const seedX = Math.max(0, Math.min(w - 1, Math.floor((localX * w) / bw)));
  const seedY = Math.max(0, Math.min(h - 1, Math.floor((localY * h) / bh)));

  const compCanvas = compositeRegion(page, bx, by, bw, bh);
  const scaledComp = document.createElement("canvas");
  scaledComp.width = w;
  scaledComp.height = h;
  scaledComp.getContext("2d")!.drawImage(compCanvas, 0, 0, w, h);
  const composite = scaledComp.getContext("2d")!.getImageData(0, 0, w, h);

  const s = paintSettings();
  const match = computeFillMask(
    composite,
    seedX,
    seedY,
    s.tolerance,
    s.contiguous,
  );
  const [fr, fg, fb] = hexToRgb(s.color);
  const fa = s.opacity;

  const edited = document.createElement("canvas");
  edited.width = w;
  edited.height = h;
  const ctx = edited.getContext("2d");
  if (!ctx) return;
  ctx.drawImage(source, 0, 0, w, h);
  const dst = ctx.getImageData(0, 0, w, h);
  const dd = dst.data;
  let changed = false;

  for (let i = 0; i < w * h; i++) {
    if (!match[i]) continue;
    const p = i * 4;
    const da = dd[p + 3] / 255;
    const outA = fa + da * (1 - fa);
    if (outA > 0) {
      dd[p] = Math.round((fr * fa + dd[p] * da * (1 - fa)) / outA);
      dd[p + 1] = Math.round((fg * fa + dd[p + 1] * da * (1 - fa)) / outA);
      dd[p + 2] = Math.round((fb * fa + dd[p + 2] * da * (1 - fa)) / outA);
    }
    dd[p + 3] = Math.round(outA * 255);
    changed = true;
  }
  if (!changed) return;

  ctx.putImageData(dst, 0, 0);
  mask.image = edited;
  if (state._compositeCache) {
    recompositeInpaintRegion(page, mask.bbox);
  } else {
    invalidateComposite(page.fileName);
  }
  canvas.render();

  try {
    const blob = await new Promise<Blob>((resolve, reject) => {
      edited.toBlob((result) =>
        result
          ? resolve(result)
          : reject(new Error("Could not encode edited mask")),
      );
    });
    const saved = await window.lumina.writeTempPng({
      data: new Uint8Array(await blob.arrayBuffer()),
      subdir: "inpaint",
      name: `${mask.id}-${Date.now()}`,
    });
    mask.imagePath = saved.path;
    history.snapshot();
    sidebar.render();
  } catch (error) {
    mask.image = originalImage;
    mask.imagePath = originalPath;
    invalidateComposite(page.fileName);
    canvas.render();
    log.error("fe", `Could not save edited mask: ${error}`);
    ui.toast(i18n.t("masks.editFailed"), "error");
  }
}

export function handleBucket(page: Page, img: { x: number; y: number }): void {
  const selectedMask =
    getEditingMask(page) ??
    page.inpaintMasks.find((m) => m.id === page._selectedMaskId);
  if (selectedMask) {
    void handleSelectedMaskBucket(page, selectedMask, img).catch((error) => {
      log.error("fe", `Could not bucket-fill selected mask: ${error}`);
      ui.toast(i18n.t("masks.editFailed"), "error");
    });
    return;
  }
  if (!requireCleanup(page)) return;
  ensureCleanupMask(page);
  ensureCleanupCanvas(page);
  clearSprite();
  const rect = applyBucket(page, img.x, img.y);
  // Blit only the filled region into the composite (full-page re-bake would
  // be wasteful — the fill is usually a small patch).
  if (rect) blitCleanupIntoComposite(page, rect);
  canvas.render();
  // Bucket is a single synchronous click — commit right away (the
  // snapshot is taken at stroke-end, same undo granularity as brush).
  void commitStrokeTracked(page, !!rect);
}
