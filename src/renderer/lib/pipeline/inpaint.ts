/* ── Lumina Pipeline — Inpainting (LaMa via Python backend) ──
 * The backend returns one RGBA patch per detection box; each patch becomes
 * an independent mask layer (Photoshop-style) composited over the original
 * image. The renderer no longer swaps to a single cleaned image.
 */
import { state } from "../state";
import * as i18n from "../i18n";
import * as storage from "../storage";
import { ui } from "../ui";
import { history } from "../history";
import { canvas } from "../canvas/index";
import { invalidateComposite, getPageRasterSource } from "../canvas/render";
import { sidebar } from "../sidebar";
import { models } from "../models";
import { log } from "../logger";
import type { BBox, InpaintMask, Page } from "../../types";
import type { PipelineStepInfo } from "./ocr";
import { showInpaintVariants } from "./inpaint-variants";
import { getRetryVariantCount } from "./inpaint-preferences";
import { mcpSession } from "../mcp/session";

export const DET_BOXES_AFTER_INPAINT_KEY = "lumina-det-boxes-after-inpaint";

let maskIdSequence = 0;

/** Convert a Windows path to a loadable file:// URL */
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
      reject(new Error("Failed to load patch image: " + p));
    };
    img.src = fileUrl(p);
  });
}

async function resolveCompositeImagePath(page: Page): Promise<string> {
  const hasMasks =
    page.inpaintMasks.some((m) => m.visible !== false && m.opacity > 0) ||
    Boolean(page.cleanupMask && page.cleanupMask.visible !== false);
  if (!hasMasks) return page.filePath;
  const src = getPageRasterSource(page);
  if (!(src instanceof HTMLCanvasElement)) return page.filePath;
  const blob: Blob | null = await new Promise((res) =>
    src.toBlob(res, "image/png"),
  );
  if (!blob) return page.filePath;
  const buf = await blob.arrayBuffer();
  const saved = await window.lumina.writeTempPng({
    data: new Uint8Array(buf),
    subdir: "inpaint-src",
    name: `${page.fileName}.png`,
  });
  return saved.path;
}

export async function inpaintPageCore(
  page: Page,
  model: string,
  boxes: Array<BBox & { type?: string }> = page.textDetections.map((d) => ({
    ...d.bbox,
    type: d.type,
  })),
  onProgress?: (p: { current: number; total: number }) => void,
  opts?: {
    imagePath?: string;
    maskPath?: string | null;
    variant?: number;
    forceAi?: boolean;
  },
): Promise<InpaintMask[]> {
  const result = await window.lumina.apiPostStream<{
    patches?: Array<{
      bbox: BBox;
      imagePath: string;
      sourceBox?: BBox;
      sourceType?: string;
    }>;
    detail?: string;
    error?: string;
  }>(
    "/inpaint/stream",
    {
      imagePath: opts?.imagePath ?? page.filePath,
      maskPath: opts?.maskPath !== undefined ? opts.maskPath : (page.maskPath ?? null),
      boxes,
      model,
      variant: opts?.variant ?? 1,
      forceAi: opts?.forceAi ?? false,
    },
    onProgress,
  );
  if (!result || !Array.isArray(result.patches))
    throw new Error(result?.detail || result?.error || "Inpaint failed");

  return Promise.all(
    result.patches.map(async (patch, i): Promise<InpaintMask> => ({
      id: `mask-${Date.now()}-${maskIdSequence++}-${i}`,
      bbox: patch.bbox,
      sourceBox: patch.sourceBox,
      sourceType: patch.sourceType,
      imagePath: patch.imagePath,
      visible: true,
      opacity: 1,
      image: await loadImage(patch.imagePath),
    })),
  );
}

function clampBoxes(page: Page, boxes: BBox[]): BBox[] {
  return boxes
    .map((box) => {
      const x = Math.max(0, Math.min(page.naturalWidth, Math.round(box.x)));
      const y = Math.max(0, Math.min(page.naturalHeight, Math.round(box.y)));
      const right = Math.max(
        x,
        Math.min(page.naturalWidth, Math.round(box.x + box.w)),
      );
      const bottom = Math.max(
        y,
        Math.min(page.naturalHeight, Math.round(box.y + box.h)),
      );
      return { x, y, w: right - x, h: bottom - y };
    })
    .filter((box) => box.w >= 6 && box.h >= 6);
}

function canvasBlob(c: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) => {
    c.toBlob((blob) => {
      if (blob) resolve(blob);
      else reject(new Error("Could not encode edited mask"));
    }, "image/png");
  });
}

function imageFromBlob(blob: Blob): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    const url = URL.createObjectURL(blob);
    image.onload = () => {
      URL.revokeObjectURL(url);
      resolve(image);
    };
    image.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error("Could not load edited mask"));
    };
    image.src = url;
  });
}

export const inpaint = {
  /** Inpaint all text detection boxes of the active page → mask layers */
  run: async function (stepInfo?: PipelineStepInfo): Promise<void> {
    const page = state.getActivePage();
    if (mcpSession.active) { ui.toast("Stop MCP session before editing", "warn"); return; }
    if (state.isRunning || !page) return;
    if (!page.textDetections.length) {
      ui.toast(i18n.t("toast.inpaintNoText"), "warn");
      return;
    }
    state.isRunning = true;

    const stepPrefix = stepInfo ? `[${stepInfo.current}/${stepInfo.total}] ` : "";
    const isFirstRun = !state._inpaintLoaded;
    const totalCount = page.textDetections.length;
    const loadingToast = ui.toast(
      isFirstRun
        ? `${stepPrefix}${i18n.t("toast.inpaintFirstRun")}`
        : `${stepPrefix}${i18n.t("toast.inpaintProgress", { current: 0, total: totalCount })}`,
      "running",
      0,
    );

    try {
      const model = models.selectedModel("inpaint") || "lama_manga";
      log.debug(
        "fe",
        `inpaint: start model=${model} boxes=${page.textDetections.length}`,
      );
      const masks = await inpaintPageCore(page, model, undefined, (p) => {
        ui.updateToast(
          loadingToast,
          `${stepPrefix}${i18n.t("toast.inpaintProgress", { current: p.current, total: p.total })}`,
        );
      });
      log.debug("fe", `inpaint: done ${masks.length} patch(es)`);

      // Replace previous masks (re-run = fresh set of patches).
      // Detection boxes remain available as a separate canvas overlay.
      page.inpaintMasks = masks;
      page.textDetections.forEach((detection) => {
        detection.inpainted = true;
      });
      page._pipelineInpaintDone = true;
      page._cleanOnlyProcessed = true;
      state._inpaintLoaded = true;
      page.showDetBoxes =
        storage.getItem(DET_BOXES_AFTER_INPAINT_KEY) === "true";
      invalidateComposite(page.fileName);

      if (state.getActivePage() === page) {
        canvas.updateBoxToggle();
        canvas.render();
        sidebar.render();
      }
      history.snapshotPage(page);
      ui.dismissToast(loadingToast);
      ui.toast(
        i18n.t("toast.inpaintDone", { count: masks.length }),
        "success",
        3000,
      );
    } catch (err) {
      log.error("fe", `Inpaint: ${err}`);
      ui.dismissToast(loadingToast);
      if (stepInfo) throw err;
      ui.toast(
        (err as Error).message || i18n.t("toast.inpaintFailed"),
        "error",
      );
    } finally {
      state.isRunning = false;
    }
  },

  /** Generate and append inpaint patches for manually selected regions. */
  runBoxes: async function (
    boxes: BBox[],
    detectionIds: string[] = [],
  ): Promise<boolean> {
    const page = state.getActivePage();
    const validBoxes = page ? clampBoxes(page, boxes) : [];
    if (state.isRunning || !page || validBoxes.length === 0) return false;

    state.isRunning = true;
    const loadingToast = ui.toast(
      i18n.t("toast.inpaintProgress", { current: 0, total: validBoxes.length }),
      "running",
      0,
    );
    try {
      const model = models.selectedModel("inpaint") || "lama_manga";
      const imagePath = await resolveCompositeImagePath(page);
      const masks = await inpaintPageCore(
        page,
        model,
        validBoxes,
        (p) => {
          ui.updateToast(
            loadingToast,
            i18n.t("toast.inpaintProgress", { current: p.current, total: p.total }),
          );
        },
        { imagePath, maskPath: null },
      );
      const ownerId = detectionIds[0];
      if (ownerId) page.inpaintMasks = page.inpaintMasks.filter((mask) => mask.ownerId !== ownerId);
      const ownedMasks = masks.map((mask) => ({ ...mask, ownerId }));
      page.inpaintMasks.push(...ownedMasks);
      if (ownedMasks.length)
        page._selectedMaskId = ownedMasks[ownedMasks.length - 1].id;
      if (masks.length && detectionIds.length) {
        const completedIds = new Set(
          masks.flatMap((mask) => {
            const source = mask.sourceBox ?? mask.bbox;
            return detectionIds.filter((id) => {
              const detection = page.textDetections.find((item) => item.id === id);
              return detection &&
                detection.bbox.x < source.x + source.w &&
                detection.bbox.x + detection.bbox.w > source.x &&
                detection.bbox.y < source.y + source.h &&
                detection.bbox.y + detection.bbox.h > source.y;
            });
          }),
        );
        page.textDetections.forEach((detection) => {
          if (completedIds.has(detection.id)) {
            detection.inpainted = true;
            detection.visible = false;
          }
        });
      }
      state._inpaintLoaded = true;
      invalidateComposite(page.fileName);
      canvas.updateBoxToggle();
      canvas.render();
      sidebar.render();
      history.snapshotPage(page);
      ui.dismissToast(loadingToast);
      ui.toast(
        i18n.t("toast.inpaintDone", { count: masks.length }),
        "success",
        3000,
      );
      return true;
    } catch (err) {
      log.error("fe", `Inpaint selected regions: ${err}`);
      ui.dismissToast(loadingToast);
      ui.toast(
        (err as Error).message || i18n.t("toast.inpaintFailed"),
        "error",
      );
      return false;
    } finally {
      state.isRunning = false;
    }
  },

  /** Generate three AI variations for one existing mask and let the user choose. */
  async retryMask(maskId: string): Promise<void> {
    const page = state.getActivePage();
    const oldMask = page?.inpaintMasks.find((mask) => mask.id === maskId);
    if (!page || !oldMask || state.isRunning) return;

    const matchingDetection = page.textDetections
      .filter((detection) => {
        const box = detection.bbox;
        return (
          box.x < oldMask.bbox.x + oldMask.bbox.w &&
          box.x + box.w > oldMask.bbox.x &&
          box.y < oldMask.bbox.y + oldMask.bbox.h &&
          box.y + box.h > oldMask.bbox.y
        );
      })
      .sort((a, b) => {
        const centerDistance = (box: BBox) =>
          Math.hypot(
            box.x + box.w / 2 - (oldMask.bbox.x + oldMask.bbox.w / 2),
            box.y + box.h / 2 - (oldMask.bbox.y + oldMask.bbox.h / 2),
          );
        return centerDistance(a.bbox) - centerDistance(b.bbox);
      })[0];
    const sourceBox =
      oldMask.sourceBox ?? matchingDetection?.bbox ?? oldMask.bbox;
    const sourceType = oldMask.sourceType ?? matchingDetection?.type;
    const model = models.selectedModel("inpaint") || "lama_manga";
    const variantCount = getRetryVariantCount();
    const variants: InpaintMask[] = [];
    state.isRunning = true;
    const loadingToast = ui.toast(
      i18n.t("masks.retryProgress", { current: 0, total: variantCount }),
      "running",
      0,
    );
    let toastVisible = true;
    try {
      for (let variant = 0; variant < variantCount; variant++) {
        const generated = await inpaintPageCore(
          page,
          model,
          [{ ...sourceBox, type: sourceType }],
          (progress) => {
            ui.updateToast(
              loadingToast,
              i18n.t("masks.retryProgress", {
                current:
                  variant + (progress.current >= progress.total ? 1 : 0),
                total: variantCount,
              }),
            );
          },
          {
            maskPath: sourceType ? page.maskPath ?? null : null,
            variant,
            forceAi: true,
          },
        );
        if (!generated[0]) throw new Error(i18n.t("masks.retryFailed"));
        variants.push(generated[0]);
        ui.updateToast(
          loadingToast,
          i18n.t("masks.retryProgress", {
            current: variant + 1,
            total: variantCount,
          }),
        );
      }
      ui.dismissToast(loadingToast);
      toastVisible = false;
      await showInpaintVariants(page, variants, async (replacement) => {
        const index = page.inpaintMasks.findIndex((mask) => mask.id === maskId);
        if (index < 0) throw new Error(i18n.t("masks.retryFailed"));
        page.inpaintMasks[index] = replacement;
        page._selectedMaskId = replacement.id;
        invalidateComposite(page.fileName);
        canvas.render();
        sidebar.render();
        history.snapshot();
        ui.toast(i18n.t("masks.retryApplied"), "success", 3000);
      });
    } catch (error) {
      if (toastVisible) ui.dismissToast(loadingToast);
      log.error("fe", `Mask inpainting retry failed: ${error}`);
      ui.toast(
        error instanceof Error ? error.message : i18n.t("masks.retryFailed"),
        "error",
      );
    } finally {
      state.isRunning = false;
    }
  },

  /** Erase the selected area from every overlapping generated inpaint mask. */
  eraseBoxes: async function (boxes: BBox[]): Promise<boolean> {
    const page = state.getActivePage();
    const validBoxes = page ? clampBoxes(page, boxes) : [];
    if (state.isRunning || !page || validBoxes.length === 0) return false;

    state.isRunning = true;
    const loadingToast = ui.toast(
      i18n.t("masks.erasingArea"),
      "running",
      0,
    );
    try {
      const edits: Array<{
        mask: InpaintMask;
        image: HTMLImageElement;
        imagePath: string;
      }> = [];
      for (const mask of page.inpaintMasks) {
        const intersecting = validBoxes.filter(
          (box) =>
            box.x < mask.bbox.x + mask.bbox.w &&
            box.x + box.w > mask.bbox.x &&
            box.y < mask.bbox.y + mask.bbox.h &&
            box.y + box.h > mask.bbox.y,
        );
        if (!intersecting.length || mask.bbox.w <= 0 || mask.bbox.h <= 0)
          continue;

        const original = mask.image ?? (await loadImage(mask.imagePath));
        const edited = document.createElement("canvas");
        edited.width =
          "naturalWidth" in original
            ? original.naturalWidth
            : original.width;
        edited.height =
          "naturalHeight" in original
            ? original.naturalHeight
            : original.height;
        const ctx = edited.getContext("2d");
        if (!ctx) throw new Error("Could not create mask editing canvas");
        ctx.drawImage(original, 0, 0, edited.width, edited.height);

        for (const box of intersecting) {
          const x = Math.max(box.x, mask.bbox.x);
          const y = Math.max(box.y, mask.bbox.y);
          const right = Math.min(
            box.x + box.w,
            mask.bbox.x + mask.bbox.w,
          );
          const bottom = Math.min(
            box.y + box.h,
            mask.bbox.y + mask.bbox.h,
          );
          const scaleX = edited.width / mask.bbox.w;
          const scaleY = edited.height / mask.bbox.h;
          ctx.clearRect(
            (x - mask.bbox.x) * scaleX,
            (y - mask.bbox.y) * scaleY,
            (right - x) * scaleX,
            (bottom - y) * scaleY,
          );
        }

        const blob = await canvasBlob(edited);
        const data = new Uint8Array(await blob.arrayBuffer());
        const saved = await window.lumina.writeTempPng({
          data,
          subdir: "inpaint",
          name: mask.id,
        });
        edits.push({
          mask,
          image: await imageFromBlob(blob),
          imagePath: saved.path,
        });
      }

      ui.dismissToast(loadingToast);
      if (!edits.length) {
        ui.toast(i18n.t("masks.eraseNoOverlap"), "warn", 3000);
        return false;
      }
      edits.forEach(({ mask, image, imagePath }) => {
        mask.image = image;
        mask.imagePath = imagePath;
      });
      invalidateComposite(page.fileName);
      canvas.render();
      sidebar.render();
      history.snapshot();
      ui.toast(
        i18n.t("masks.eraseDone", { count: edits.length }),
        "success",
        3000,
      );
      return true;
    } catch (err) {
      log.error("fe", `Erase inpaint mask region: ${err}`);
      ui.dismissToast(loadingToast);
      ui.toast(
        (err as Error).message || i18n.t("masks.eraseFailed"),
        "error",
      );
      return false;
    } finally {
      state.isRunning = false;
    }
  },
};
