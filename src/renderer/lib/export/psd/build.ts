/** Compose PSD document from a Lumina Page. */
import type { Psd, Layer } from "ag-psd";
import type { Page } from "../../../types";
import { ensureCleanupCanvas } from "../../canvas/tools/paint/shared";
import {
  ensureMaskImages,
  ensureLayerImages,
  ensureCleanupForExport,
} from "../render";
import * as pageImages from "../../project/page-images";
import { exportBounds } from "../state";
import { mapLayerToPsdText } from "./text-map";
import { renderTextLayerImageData } from "./text-render";
import { adjustedImageSource, imageFlips } from "../../canvas/image-adjustments";
import {
  getStrokeDashArray,
  nodesToSvgPath,
} from "../../canvas/tools/pen/path-math";

/** Render to offscreen canvas and return PixelData for ag-psd. */
function renderToImageData(
  drawFn: (ctx: CanvasRenderingContext2D) => void,
  w: number,
  h: number,
): NonNullable<Layer["imageData"]> {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  const ctx = c.getContext("2d")!;
  drawFn(ctx);
  const id = ctx.getImageData(0, 0, w, h);
  return { width: w, height: h, data: new Uint8Array(id.data) };
}

/** Axis-aligned bounds of a bbox rotated around its top-left corner. */
function rotatedAabb(
  bbox: { x: number; y: number; w: number; h: number },
  rotation: number,
  pad = 0,
): { minX: number; minY: number; maxX: number; maxY: number } {
  const rad = (rotation * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  const corners = [
    [-pad, -pad],
    [bbox.w + pad, -pad],
    [-pad, bbox.h + pad],
    [bbox.w + pad, bbox.h + pad],
  ];
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const [lx, ly] of corners) {
    const x = bbox.x + cos * lx - sin * ly;
    const y = bbox.y + sin * lx + cos * ly;
    minX = Math.min(minX, x);
    minY = Math.min(minY, y);
    maxX = Math.max(maxX, x);
    maxY = Math.max(maxY, y);
  }
  return { minX, minY, maxX, maxY };
}

/**
 * Render content rotated around the bbox top-left corner (same pivot as
 * Konva groups) and return its image data plus rotated layer bounds.
 */
function renderRotatedLayer(
  drawFn: (ctx: CanvasRenderingContext2D) => void,
  bbox: { x: number; y: number; w: number; h: number },
  rotation: number,
  offsetX: number,
  offsetY: number,
  pad = 0,
): {
  imageData: NonNullable<Layer["imageData"]>;
  top: number;
  left: number;
  bottom: number;
  right: number;
} {
  const aabb = rotatedAabb(bbox, rotation, pad);
  const w = Math.max(1, Math.ceil(aabb.maxX - aabb.minX));
  const h = Math.max(1, Math.ceil(aabb.maxY - aabb.minY));
  const rad = (rotation * Math.PI) / 180;
  const imageData = renderToImageData(
    (ctx) => {
      ctx.translate(-aabb.minX, -aabb.minY);
      ctx.translate(bbox.x, bbox.y);
      ctx.rotate(rad);
      drawFn(ctx);
    },
    w,
    h,
  );
  return {
    imageData,
    top: offsetY + aabb.minY,
    left: offsetX + aabb.minX,
    bottom: offsetY + aabb.maxY,
    right: offsetX + aabb.maxX,
  };
}

/**
 * Build a multi-page PSD document with Photoshop Artboards.
 *
 * Each page becomes a formal Photoshop Artboard arranged in a grid
 * (4 per row) with spacing/margin between pages.
 */
export async function buildPsdDocument(
  pages: Page[],
  onProgress?: (current: number, total: number) => void,
): Promise<Psd> {
  if (pages.length === 0) throw new Error("No pages to export");

  const gap = 100; // Spacing in pixels between artboards
  const cols = Math.min(4, pages.length);
  const rows = Math.ceil(pages.length / cols);

  // Measure per-column max width and per-row max height to accommodate varying page sizes
  const colWidths = new Array<number>(cols).fill(0);
  const rowHeights = new Array<number>(rows).fill(0);
  for (let i = 0; i < pages.length; i++) {
    const col = i % cols;
    const row = Math.floor(i / cols);
    const bounds = exportBounds(pages[i]);
    colWidths[col] = Math.max(colWidths[col], bounds.w);
    rowHeights[row] = Math.max(rowHeights[row], bounds.h);
  }

  const colOffsets = new Array<number>(cols).fill(0);
  for (let c = 1; c < cols; c++) {
    colOffsets[c] = colOffsets[c - 1] + colWidths[c - 1] + gap;
  }
  const rowOffsets = new Array<number>(rows).fill(0);
  for (let r = 1; r < rows; r++) {
    rowOffsets[r] = rowOffsets[r - 1] + rowHeights[r - 1] + gap;
  }

  const totalW = colOffsets[cols - 1] + colWidths[cols - 1];
  const totalH = rowOffsets[rows - 1] + rowHeights[rows - 1];

  const children: Layer[] = [];

  for (let i = 0; i < pages.length; i++) {
    onProgress?.(i + 1, pages.length);
    const p = pages[i];

    // Ensure assets are decoded/loaded before reading pixels
    await ensureMaskImages(p);
    await ensureLayerImages(p);
    await ensureCleanupForExport(p);
    if (!p.image) await pageImages.ensurePageImage(p);

    const col = i % cols;
    const row = Math.floor(i / cols);
    const left = colOffsets[col];
    const top = rowOffsets[row];
    const bounds = exportBounds(p);
    const right = left + bounds.w;
    const bottom = top + bounds.h;

    children.push({
      name: `Page ${i + 1}`,
      hidden: false,
      opened: false,
      left,
      top,
      right,
      bottom,
      artboard: {
        rect: { top, left, bottom, right },
      },
      // Group mask clips editable child layers to the artboard in PSD readers
      // that support raster masks on artboard groups.
      mask: {
        top, left, bottom, right,
        defaultColor: 0,
        imageData: {
          width: bounds.w,
          height: bounds.h,
          data: new Uint8Array(bounds.w * bounds.h * 4).fill(255),
        },
      },
      children: buildPageLayers(p, left - bounds.x, top - bounds.y),
    });

    // Yield to event loop so UI stays responsive
    if (i < pages.length - 1) {
      await new Promise<void>((r) => setTimeout(r, 0));
    }
  }

  return { width: totalW, height: totalH, children };
}

/** Build one page as a standalone PSD without an artboard wrapper. */
export async function buildPsdPageDocument(page: Page): Promise<Psd> {
  await ensureMaskImages(page);
  await ensureLayerImages(page);
  await ensureCleanupForExport(page);
  if (!page.image) await pageImages.ensurePageImage(page);

  const bounds = exportBounds(page);
  return {
    width: bounds.w,
    height: bounds.h,
    children: buildPageLayers(page, -bounds.x, -bounds.y),
  };
}

/**
 * Build layer children for a single page.
 * All layers are positioned at (offsetX, offsetY) on the PSD canvas.
 */
function buildPageLayers(
  page: Page,
  offsetX: number,
  offsetY: number,
): Layer[] {
  const w = page.naturalWidth;
  const h = page.naturalHeight;
  const children: Layer[] = [];

  if (!page.image) throw new Error("Page image unavailable for PSD export");

  // Background
  children.push({
    name: "Background",
    top: offsetY,
    left: offsetX,
    bottom: offsetY + h,
    right: offsetX + w,
    imageData: renderToImageData(
      (ctx) => ctx.drawImage(page.image!, 0, 0, w, h),
      w,
      h,
    ),
  });

  // Composite inpaint patches + cleanup → single Cleanup layer
  const hasCleanup =
    page.cleanupMask?.visible &&
    (page.cleanupMask?.imagePath || page.cleanupMask?.cleanupCanvas);
  const hasInpaint = page.inpaintMasks.some((m) => m.visible && m.image);
  if (hasCleanup || hasInpaint) {
    children.push({
      name: "Cleanup",
      top: offsetY,
      left: offsetX,
      bottom: offsetY + h,
      right: offsetX + w,
      imageData: renderToImageData(
        (ctx) => {
          for (const m of page.inpaintMasks) {
            if (!m.visible || !m.image) continue;
            ctx.globalAlpha = m.opacity;
            ctx.drawImage(m.image, m.bbox.x, m.bbox.y, m.bbox.w, m.bbox.h);
          }
          const cc = page.cleanupMask ? ensureCleanupCanvas(page) : null;
          if (cc && page.cleanupMask?.visible) {
            ctx.globalAlpha = page.cleanupMask.opacity;
            ctx.drawImage(cc, 0, 0);
          }
          ctx.globalAlpha = 1;
        },
        w,
        h,
      ),
    });
  }

  // Text & image layers
  for (const lay of [...page.layers].reverse()) {
    if (!lay.visible) continue;
    if (lay.type === "image") {
      const imgSource = lay.imageCanvas as unknown;
      if (
        imgSource instanceof HTMLCanvasElement ||
        imgSource instanceof HTMLImageElement
      ) {
        const rotation = lay.typography?.rotation || 0;
        const source = adjustedImageSource(imgSource, lay.imageAdjustments);
        const flips = imageFlips(lay);
        const rendered = renderRotatedLayer(
          (ctx) => {
            ctx.translate(flips.x ? lay.bbox.w : 0, flips.y ? lay.bbox.h : 0);
            ctx.scale(flips.x ? -1 : 1, flips.y ? -1 : 1);
            ctx.drawImage(source, 0, 0, lay.bbox.w, lay.bbox.h);
          },
          lay.bbox,
          rotation,
          offsetX,
          offsetY,
        );
        children.push({
          name: lay.name || "Object",
          blendMode: (lay.blendMode?.replace(/-/g, " ") ?? "normal") as Layer["blendMode"],
          top: rendered.top,
          left: rendered.left,
          bottom: rendered.bottom,
          right: rendered.right,
          opacity: lay.opacity ?? 1,
          imageData: rendered.imageData,
        });
      }
      continue;
    }
    if (lay.type === "shape") {
      const pathData = nodesToSvgPath(
        lay.pathNodes || [],
        lay.pathClosed !== false,
        lay.bbox.x,
        lay.bbox.y,
      );
      if (pathData) {
        const st = lay.shapeStyle;
        const pad = st?.stroke ? Math.ceil(st.strokeWidth || 2) : 0;
        const rotation = lay.typography?.rotation || 0;
        const rendered = renderRotatedLayer(
          (ctx) => {
            const p2d = new Path2D(pathData);
            if (st?.fill) {
              ctx.fillStyle = st.fill;
              ctx.fill(p2d);
            }
            if (st?.stroke) {
              const sw = st.strokeWidth ?? 2;
              const cap = st.lineCap ?? "round";
              ctx.strokeStyle = st.stroke;
              ctx.lineWidth = sw;
              ctx.lineJoin = st.lineJoin ?? "round";
              ctx.lineCap = cap;
              ctx.setLineDash(getStrokeDashArray(st.strokeDash, sw, cap));
              ctx.stroke(p2d);
              ctx.setLineDash([]);
            }
          },
          lay.bbox,
          rotation,
          offsetX,
          offsetY,
          pad,
        );
        children.push({
          name: lay.name || "Shape",
          top: rendered.top,
          left: rendered.left,
          bottom: rendered.bottom,
          right: rendered.right,
          opacity: lay.opacity ?? 1,
          imageData: rendered.imageData,
        });
      }
      continue;
    }
    if (lay.type === "text-dialogue" && page.inpaintMasks.length === 0)
      continue;
    const text = lay.translation || lay.source || "";
    if (!text) continue;
    const psLayer = mapLayerToPsdText(lay, offsetX, offsetY);
    if (psLayer) {
      psLayer.imageData = renderTextLayerImageData(lay, text);
      children.push(psLayer);
    }
  }

  return children;
}
