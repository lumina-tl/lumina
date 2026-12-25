/** Offscreen 1:1 page rendering for export. */

import Konva from "konva";
import { canvas } from "../canvas/index";
import { makeNode, makeImageLayerNode, makeShapeLayerNode } from "../canvas/tools/text/node-factory";
import { addPerspectiveImage } from "../canvas/tools/text/perspective";
import { ensureCleanupCanvas } from "../canvas/tools/paint/shared";
import * as pageImages from "../project/page-images";
import type { Page } from "../../types";
import { st } from "./state";
import { shouldRenderDialogueText } from "./text-render-condition";

function fileUrl(p: string): string {
  let norm = p.replace(/\\/g, "/");
  if (!norm.startsWith("/")) norm = "/" + norm;
  return "file://" + encodeURI(norm).replace(/#/g, "%23").replace(/\?/g, "%3F");
}

function loadImage(p: string): Promise<HTMLImageElement> {
  return new Promise(function (resolve, reject) {
    const img = new Image();
    img.onload = function () {
      resolve(img);
    };
    img.onerror = function () {
      reject(new Error("Failed to load image: " + p));
    };
    img.src = fileUrl(p);
  });
}

/** Saved projects don't carry the decoded mask images — reload them. */
export async function ensureMaskImages(page: Page): Promise<void> {
  for (const m of page.inpaintMasks) {
    if (m.image) continue;
    try {
      m.image = await loadImage(m.imagePath);
    } catch {
      m.image = undefined; // skip silently — nothing to composite anyway
    }
  }
}

/** Saved projects don't carry decoded image-layer canvases — reload from imagePath. */
export async function ensureLayerImages(page: Page): Promise<void> {
  const missing: string[] = [];
  for (const lay of page.layers) {
    if (lay.type !== "image") continue;
    if (lay.imageCanvas instanceof HTMLCanvasElement) {
      lay.imageMissing = false;
      continue;
    }
    delete lay.imageCanvas;
    try {
      if (!lay.imagePath) throw new Error("Missing image path");
      const img = await loadImage(lay.imagePath);
      const c = document.createElement("canvas");
      c.width = img.naturalWidth;
      c.height = img.naturalHeight;
      const ctx = c.getContext("2d");
      if (!ctx) throw new Error("Canvas unavailable");
      ctx.drawImage(img, 0, 0);
      lay.imageCanvas = c;
      lay.imageMissing = false;
    } catch {
      lay.imageCanvas = undefined;
      lay.imageMissing = true;
      missing.push(lay.name || lay.id);
    }
  }
  if (missing.length) {
    throw new Error(`Cannot export; missing image layer(s): ${missing.join(", ")}`);
  }
}

/** Hydrate cleanup canvas from PNG before compositing for export. */
export function ensureCleanupForExport(page: Page): Promise<void> {
  const mask = page.cleanupMask;
  if (!mask || !mask.imagePath || mask._hydrated) return Promise.resolve();
  const c = ensureCleanupCanvas(page);
  if (!c) return Promise.resolve();
  return new Promise(function (resolve) {
    const img = new Image();
    img.onload = function () {
      const ctx = c.getContext("2d")!;
      ctx.clearRect(0, 0, c.width, c.height);
      ctx.drawImage(img, 0, 0);
      mask._hydrated = true;
      resolve();
    };
    img.onerror = function () {
      resolve(); // file missing — leave blank
    };
    img.src = fileUrl(mask.imagePath as string);
  });
}

function dataUrlToBytes(dataUrl: string): Uint8Array {
  const bin = atob(dataUrl.split(",")[1]);
  const arr = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
  return arr;
}

function fmtBytes(b: number): string {
  if (b >= 1024 * 1024 * 1024)
    return (b / (1024 * 1024 * 1024)).toFixed(2) + " GB";
  if (b >= 1024 * 1024) return (b / (1024 * 1024)).toFixed(1) + " MB";
  return Math.max(1, Math.round(b / 1024)) + " KB";
}

export function estSize(page: Page): string {
  const px = page.naturalWidth * page.naturalHeight;
  if (st.container === "pdf") return fmtBytes(px * 2);
  const bytes =
    st.imageFormat === "jpg"
      ? px * 3 * (0.08 + (st.quality / 100) * 0.25)
      : st.imageFormat === "webp"
        ? px * (0.12 + (st.quality / 100) * 0.18)
        : px * 2;
  return fmtBytes(bytes);
}

/** Composite one page at natural 1:1 into an offscreen canvas.
 * Mirrors canvas render order: background → inpaint masks → text layers. */
export async function renderPageToCanvas(
  page: Page,
  allowMissingLayerImages = false,
): Promise<HTMLCanvasElement> {
  // Ensure inpaint mask images, image-layer canvases, + cleanup layer canvas are
  // loaded before compositing (saved projects don't carry decoded images; LRU can evict).
  await ensureMaskImages(page);
  if (allowMissingLayerImages) {
    try {
      await ensureLayerImages(page);
    } catch {
      // Preview the available content; export callers remain strict.
    }
  } else {
    await ensureLayerImages(page);
  }
  await ensureCleanupForExport(page);
  // The page bitmap may be unloaded (LRU) — decode it for export.
  if (!page.image) await pageImages.ensurePageImage(page);
  const img = page.image;
  if (!img) throw new Error("Page image unavailable for export");

  const host = document.createElement("div");
  host.style.cssText =
    "position:fixed;left:-10000px;top:0;width:1px;height:1px;overflow:hidden;";
  document.body.appendChild(host);
  const stage = new Konva.Stage({
    container: host,
    width: page.naturalWidth,
    height: page.naturalHeight,
  });
  const layer = new Konva.Layer();
  stage.add(layer);

  if (page.backgroundVisible !== false) {
    layer.add(
      new Konva.Image({
        image: img,
        x: 0,
        y: 0,
        width: page.naturalWidth,
        height: page.naturalHeight,
      }),
    );
  }

  for (const m of page.inpaintMasks) {
    if (!m.visible || !m.image) continue;
    layer.add(
      new Konva.Image({
        image: m.image,
        x: m.bbox.x,
        y: m.bbox.y,
        width: m.bbox.w,
        height: m.bbox.h,
        opacity: m.opacity,
      }),
    );
  }

  // Cleanup raster layer (brush/eraser/bucket) — full-page, above patches.
  const cc = page.cleanupMask ? ensureCleanupCanvas(page) : null;
  if (page.cleanupMask && cc && page.cleanupMask.visible) {
    layer.add(
      new Konva.Image({
        image: cc,
        x: 0,
        y: 0,
        width: page.naturalWidth,
        height: page.naturalHeight,
        opacity: page.cleanupMask.opacity,
      }),
    );
  }

  // makeNode()/imgToStage() read the live screen scale/offset — pin them to
  // natural space (sr=1, offset 0) so text lands pixel-identical to the editor.
  const origSr = canvas.getScaleRatio;
  const origOff = canvas.getOffset;
  canvas.getScaleRatio = function () {
    return 1;
  };
  canvas.getOffset = function () {
    return { x: 0, y: 0 };
  };
  try {
    for (const lay of [...page.layers].reverse()) {
      if (!lay.visible) continue;
      if (lay.type === "image") {
        const imgSource = lay.imageCanvas as unknown;
        if (
          imgSource instanceof HTMLCanvasElement ||
          imgSource instanceof HTMLImageElement
        ) {
          const imageNode = makeImageLayerNode(lay);
          addPerspectiveImage(lay, imageNode, 1);
          layer.add(imageNode);
        }
        continue;
      }
      if (lay.type === "shape") {
        const shape = makeShapeLayerNode(lay);
        addPerspectiveImage(lay, shape, 1);
        layer.add(shape);
        continue;
      }
      // Dialogue visibility follows per-detection inpaint or overlapping visible fill.
      if (lay.type === "text-dialogue" && !shouldRenderDialogueText(page, page.textDetections.find((detection) => detection.id === lay.detectionId)?.inpainted, page.textDetections.find((detection) => detection.id === lay.detectionId)?.bbox)) {
        continue;
      }
      const text = lay.translation || lay.source || "";
      if (!text) continue;
      const textNode = makeNode(lay, text);
      addPerspectiveImage(lay, textNode, 1);
      layer.add(textNode);
    }
  } finally {
    canvas.getScaleRatio = origSr;
    canvas.getOffset = origOff;
  }
  layer.draw();

  const out = stage.toCanvas();
  stage.destroy();
  host.remove();
  return out;
}

/** Encode one rendered page as PNG, JPEG, or WebP bytes. */
export async function renderPage(
  page: Page,
  format: "png" | "jpg" | "webp",
  quality: number,
): Promise<Uint8Array> {
  const c = await renderPageToCanvas(page);
  if (format === "png") {
    return dataUrlToBytes(c.toDataURL("image/png"));
  }
  if (format === "webp") {
    const dataUrl = c.toDataURL("image/webp", quality / 100);
    if (!dataUrl.startsWith("data:image/webp;")) {
      throw new Error("WebP export is not supported");
    }
    return dataUrlToBytes(dataUrl);
  }
  // JPEG has no alpha — composite over white like a flattened export.
  const jc = document.createElement("canvas");
  jc.width = page.naturalWidth;
  jc.height = page.naturalHeight;
  const ctx = jc.getContext("2d") as CanvasRenderingContext2D;
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, jc.width, jc.height);
  ctx.drawImage(c, 0, 0);
  return dataUrlToBytes(jc.toDataURL("image/jpeg", quality / 100));
}
