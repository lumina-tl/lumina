import * as i18n from "../i18n";
import { ui } from "../ui";
import type { InpaintMask, Page } from "../../types";

function fileUrl(filePath: string): string {
  let normalized = filePath.replace(/\\/g, "/");
  if (!normalized.startsWith("/")) normalized = "/" + normalized;
  return "file://" + encodeURI(normalized).replace(/#/g, "%23").replace(/\?/g, "%3F");
}

function loadImage(filePath: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error("Could not load preview image"));
    image.src = fileUrl(filePath);
  });
}

function patchCanvasImage(mask: InpaintMask): CanvasImageSource {
  if (!mask.image) throw new Error("Inpaint patch is not loaded");
  return mask.image;
}

async function blendMasks(
  first: InpaintMask,
  second: InpaintMask,
): Promise<InpaintMask> {
  const left = Math.min(first.bbox.x, second.bbox.x);
  const top = Math.min(first.bbox.y, second.bbox.y);
  const right = Math.max(
    first.bbox.x + first.bbox.w,
    second.bbox.x + second.bbox.w,
  );
  const bottom = Math.max(
    first.bbox.y + first.bbox.h,
    second.bbox.y + second.bbox.h,
  );
  const width = right - left;
  const height = bottom - top;
  const layers = [first, second].map((mask) => {
    const layer = document.createElement("canvas");
    layer.width = width;
    layer.height = height;
    const context = layer.getContext("2d");
    if (!context) throw new Error("Could not create blend canvas");
    context.drawImage(
      patchCanvasImage(mask),
      mask.bbox.x - left,
      mask.bbox.y - top,
      mask.bbox.w,
      mask.bbox.h,
    );
    return { layer, context };
  });
  const firstPixels = layers[0].context.getImageData(0, 0, width, height);
  const secondPixels = layers[1].context.getImageData(0, 0, width, height);
  const blended = document.createElement("canvas");
  blended.width = width;
  blended.height = height;
  const output = blended.getContext("2d");
  if (!output) throw new Error("Could not create blend output");
  const pixels = output.createImageData(width, height);

  for (let i = 0; i < pixels.data.length; i += 4) {
    const firstAlpha = firstPixels.data[i + 3] / 255;
    const secondAlpha = secondPixels.data[i + 3] / 255;
    const totalAlpha = firstAlpha + secondAlpha;
    if (totalAlpha === 0) continue;
    for (let channel = 0; channel < 3; channel++) {
      pixels.data[i + channel] = Math.round(
        (firstPixels.data[i + channel] * firstAlpha +
          secondPixels.data[i + channel] * secondAlpha) /
          totalAlpha,
      );
    }
    pixels.data[i + 3] = Math.round(Math.max(firstAlpha, secondAlpha) * 255);
  }
  output.putImageData(pixels, 0, 0);

  const blob = await new Promise<Blob | null>((resolve) =>
    blended.toBlob(resolve, "image/png"),
  );
  if (!blob) throw new Error("Could not encode blended patch");
  const saved = await window.lumina.writeTempPng({
    data: new Uint8Array(await blob.arrayBuffer()),
    subdir: "inpaint",
    name: `blend-${Date.now()}`,
  });
  const image = await loadImage(saved.path);
  return {
    id: `mask-blend-${Date.now()}`,
    bbox: { x: left, y: top, w: width, h: height },
    sourceBox: first.sourceBox ?? second.sourceBox,
    sourceType: first.sourceType ?? second.sourceType,
    imagePath: saved.path,
    visible: true,
    opacity: 1,
    image,
  };
}

export async function showInpaintVariants(
  page: Page,
  variants: InpaintMask[],
  apply: (mask: InpaintMask) => Promise<void>,
): Promise<void> {
  const background = page.image ?? (await loadImage(page.filePath));
  const overlay = document.createElement("div");
  overlay.className = "inpaint-variant-overlay";
  overlay.setAttribute("role", "dialog");
  overlay.setAttribute("aria-modal", "true");

  const dialog = document.createElement("div");
  dialog.className = "inpaint-variant-dialog";
  const title = document.createElement("h2");
  title.textContent = i18n.t("masks.variantsTitle");
  const description = document.createElement("p");
  description.textContent = i18n.t("masks.variantsHint");
  const cards = document.createElement("div");
  cards.className = "inpaint-variant-cards";
  const selected = new Set<number>();
  const blendButton = document.createElement("button");
  blendButton.className = "btn primary";
  blendButton.textContent = i18n.t("masks.variantBlendApply");
  blendButton.disabled = true;
  const cancelButton = document.createElement("button");
  cancelButton.className = "btn";
  cancelButton.textContent = i18n.t("masks.variantCancel");
  const footer = document.createElement("div");
  footer.className = "inpaint-variant-footer";
  footer.append(blendButton, cancelButton);
  dialog.append(title, description, cards, footer);
  overlay.appendChild(dialog);
  document.body.appendChild(overlay);

  return new Promise<void>((resolve) => {
    let applying = false;
    let closed = false;
    const close = () => {
      if (closed) return;
      closed = true;
      document.removeEventListener("keydown", onKeyDown);
      overlay.remove();
      resolve();
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !applying) close();
    };
    document.addEventListener("keydown", onKeyDown);
    overlay.addEventListener("click", (event) => {
      if (event.target === overlay && !applying) close();
    });

    const setBusy = (busy: boolean) => {
      applying = busy;
      overlay
        .querySelectorAll<HTMLButtonElement>("button")
        .forEach((button) => (button.disabled = busy));
    };
    const applyMask = async (mask: InpaintMask) => {
      setBusy(true);
      try {
        await apply(mask);
        close();
      } catch (error) {
        setBusy(false);
        ui.toast(
          error instanceof Error ? error.message : i18n.t("masks.retryFailed"),
          "error",
        );
      }
    };

    variants.forEach((mask, index) => {
      const card = document.createElement("article");
      card.className = "inpaint-variant-card";
      const canvas = document.createElement("canvas");
      canvas.width = 320;
      canvas.height = 160;
      const context = canvas.getContext("2d");
      if (!context) {
        close();
        ui.toast(i18n.t("masks.retryFailed"), "error");
        return;
      }
      context.fillStyle = "#19191f";
      context.fillRect(0, 0, canvas.width, canvas.height);
      const scale = Math.min(
        (canvas.width - 16) / Math.max(1, mask.bbox.w),
        (canvas.height - 16) / Math.max(1, mask.bbox.h),
      );
      const width = mask.bbox.w * scale;
      const height = mask.bbox.h * scale;
      const x = (canvas.width - width) / 2;
      const y = (canvas.height - height) / 2;
      context.drawImage(
        background,
        mask.bbox.x,
        mask.bbox.y,
        mask.bbox.w,
        mask.bbox.h,
        x,
        y,
        width,
        height,
      );
      context.drawImage(patchCanvasImage(mask), x, y, width, height);

      const label = document.createElement("h3");
      label.textContent = i18n.t("masks.variantNumber", { number: index + 1 });
      const useButton = document.createElement("button");
      useButton.className = "btn";
      useButton.textContent = i18n.t("masks.variantUse");
      useButton.addEventListener("click", () => void applyMask(mask));
      const checkboxLabel = document.createElement("label");
      checkboxLabel.className = "inpaint-variant-check";
      const checkbox = document.createElement("input");
      checkbox.type = "checkbox";
      checkbox.addEventListener("change", () => {
        if (checkbox.checked && selected.size === 2) {
          checkbox.checked = false;
          return;
        }
        if (checkbox.checked) selected.add(index);
        else selected.delete(index);
        blendButton.disabled = selected.size !== 2;
      });
      const checkText = document.createElement("span");
      checkText.textContent = i18n.t("masks.variantBlend");
      checkboxLabel.append(checkbox, checkText);
      card.append(canvas, label, useButton, checkboxLabel);
      cards.appendChild(card);
    });

    blendButton.addEventListener("click", () => {
      if (selected.size !== 2) return;
      const [first, second] = Array.from(selected);
      void blendMasks(variants[first], variants[second])
        .then((mask) => applyMask(mask))
        .catch((error) => {
          ui.toast(
            error instanceof Error ? error.message : i18n.t("masks.retryFailed"),
            "error",
          );
        });
    });
    cancelButton.addEventListener("click", close);
    overlay.classList.add("show");
  });
}
