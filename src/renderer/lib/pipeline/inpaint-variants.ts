import * as i18n from "../i18n";
import { ui } from "../ui";
import type { BBox, InpaintMask, Page } from "../../types";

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

interface BlendPlan {
  bbox: BBox;
  first: ImageData;
  second: ImageData;
  automatic: ImageData;
}

function createBlendPlan(
  first: InpaintMask,
  second: InpaintMask,
): BlendPlan {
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
  return {
    bbox: { x: left, y: top, w: width, h: height },
    first: firstPixels,
    second: secondPixels,
    automatic: pixels,
  };
}

function composeBlend(plan: BlendPlan, ownership?: ImageData): ImageData {
  const pixels = new ImageData(
    new Uint8ClampedArray(plan.automatic.data),
    plan.bbox.w,
    plan.bbox.h,
  );
  if (!ownership) return pixels;

  for (let i = 0; i < pixels.data.length; i += 4) {
    if (ownership.data[i + 3] === 0) continue;
    const source =
      ownership.data[i] > ownership.data[i + 2] ? plan.first : plan.second;
    const strength = ownership.data[i + 3] / 255;
    for (let channel = 0; channel < 4; channel++) {
      pixels.data[i + channel] = Math.round(
        pixels.data[i + channel] * (1 - strength) +
          source.data[i + channel] * strength,
      );
    }
  }
  return pixels;
}

async function saveBlend(
  first: InpaintMask,
  second: InpaintMask,
  plan: BlendPlan,
  pixels: ImageData,
): Promise<InpaintMask> {
  const merged = document.createElement("canvas");
  merged.width = plan.bbox.w;
  merged.height = plan.bbox.h;
  const context = merged.getContext("2d");
  if (!context) throw new Error("Could not create blend output");
  context.putImageData(pixels, 0, 0);

  const blob = await new Promise<Blob | null>((resolve) =>
    merged.toBlob(resolve, "image/png"),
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
    bbox: plan.bbox,
    sourceBox: first.sourceBox ?? second.sourceBox,
    sourceType: first.sourceType ?? second.sourceType,
    imagePath: saved.path,
    visible: true,
    opacity: 1,
    image,
  };
}

async function blendMasks(
  first: InpaintMask,
  second: InpaintMask,
): Promise<InpaintMask> {
  const plan = createBlendPlan(first, second);
  return saveBlend(first, second, plan, plan.automatic);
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
  const choicePanel = document.createElement("div");
  choicePanel.className = "inpaint-variant-choice hidden";
  const manualPanel = document.createElement("div");
  manualPanel.className = "inpaint-variant-manual hidden";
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
  dialog.append(title, description, cards, choicePanel, manualPanel, footer);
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
        .querySelectorAll<HTMLButtonElement | HTMLInputElement>(
          "button, input",
        )
        .forEach((control) => (control.disabled = busy));
      overlay
        .querySelectorAll<HTMLCanvasElement>(".inpaint-variant-manual-canvas")
        .forEach((canvas) => {
          canvas.style.pointerEvents = busy ? "none" : "";
        });
      overlay
        .querySelectorAll<HTMLElement>(".inpaint-manual-brush-cursor")
        .forEach((cursor) => {
          if (busy) cursor.style.display = "none";
        });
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

    const makeButton = (text: string, primary = false): HTMLButtonElement => {
      const button = document.createElement("button");
      button.type = "button";
      button.className = primary ? "btn primary" : "btn";
      button.textContent = text;
      return button;
    };

    const showVariants = () => {
      title.textContent = i18n.t("masks.variantsTitle");
      description.textContent = i18n.t("masks.variantsHint");
      cards.classList.remove("hidden");
      choicePanel.classList.add("hidden");
      manualPanel.classList.add("hidden");
      cards.replaceChildren();
      variants.forEach((mask, index) => {
        const card = document.createElement("article");
        card.className = "inpaint-variant-card";
        const preview = document.createElement("canvas");
        preview.width = 320;
        preview.height = 160;
        const context = preview.getContext("2d");
        if (!context) {
          close();
          ui.toast(i18n.t("masks.retryFailed"), "error");
          return;
        }
        context.fillStyle = "#19191f";
        context.fillRect(0, 0, preview.width, preview.height);
        const scale = Math.min(
          (preview.width - 16) / Math.max(1, mask.bbox.w),
          (preview.height - 16) / Math.max(1, mask.bbox.h),
        );
        const width = mask.bbox.w * scale;
        const height = mask.bbox.h * scale;
        const x = (preview.width - width) / 2;
        const y = (preview.height - height) / 2;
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
        label.textContent = i18n.t("masks.variantNumber", {
          number: index + 1,
        });
        const useButton = makeButton(i18n.t("masks.variantUse"));
        useButton.addEventListener("click", () => void applyMask(mask));
        const checkboxLabel = document.createElement("label");
        checkboxLabel.className = "inpaint-variant-check";
        const checkbox = document.createElement("input");
        checkbox.type = "checkbox";
        checkbox.checked = selected.has(index);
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
        card.append(preview, label, useButton, checkboxLabel);
        cards.appendChild(card);
      });
      blendButton.disabled = selected.size !== 2;
      footer.replaceChildren(blendButton, cancelButton);
    };

    const showChoice = (firstIndex: number, secondIndex: number) => {
      title.textContent = i18n.t("masks.blendChoiceTitle");
      description.textContent = i18n.t("masks.blendChoiceHint");
      cards.classList.add("hidden");
      manualPanel.classList.add("hidden");
      choicePanel.classList.remove("hidden");
      choicePanel.replaceChildren();
      const automaticButton = makeButton(
        i18n.t("masks.blendAutomatic"),
        true,
      );
      automaticButton.addEventListener("click", () => {
        void (async () => {
          setBusy(true);
          try {
            const mask = await blendMasks(
              variants[firstIndex],
              variants[secondIndex],
            );
            await applyMask(mask);
          } catch (error) {
            setBusy(false);
            ui.toast(
              error instanceof Error
                ? error.message
                : i18n.t("masks.retryFailed"),
              "error",
            );
          }
        })();
      });
      const manualButton = makeButton(i18n.t("masks.blendManual"));
      manualButton.addEventListener("click", () => {
        showManualBlend(firstIndex, secondIndex);
      });
      choicePanel.append(automaticButton, manualButton);
      const backButton = makeButton(i18n.t("masks.blendBack"));
      backButton.addEventListener("click", showVariants);
      footer.replaceChildren(backButton, cancelButton);
    };

    const showManualBlend = (firstIndex: number, secondIndex: number) => {
      const first = variants[firstIndex];
      const second = variants[secondIndex];
      let plan: BlendPlan;
      try {
        plan = createBlendPlan(first, second);
      } catch (error) {
        ui.toast(
          error instanceof Error ? error.message : i18n.t("masks.retryFailed"),
          "error",
        );
        return;
      }

      title.textContent = i18n.t("masks.blendManualTitle");
      description.textContent = i18n.t("masks.blendManualHint");
      cards.classList.add("hidden");
      choicePanel.classList.add("hidden");
      manualPanel.classList.remove("hidden");
      manualPanel.replaceChildren();

      const sourcePicker = document.createElement("div");
      sourcePicker.className = "inpaint-variant-source-picker";
      let activeSource = 0;
      const sourceIndexes = [firstIndex, secondIndex];
      const sourceButtons: HTMLButtonElement[] = [];
      sourceIndexes.forEach((index, i) => {
        const button = makeButton(
          i18n.t("masks.blendKeep", { number: index + 1 }),
          i === activeSource,
        );
        button.addEventListener("click", () => {
          activeSource = i;
          sourceButtons.forEach((item, buttonIndex) => {
            item.classList.toggle("primary", buttonIndex === activeSource);
          });
        });
        sourcePicker.appendChild(button);
        sourceButtons.push(button);
      });

      const brushLabel = document.createElement("label");
      brushLabel.className = "inpaint-variant-brush";
      const brushText = document.createElement("span");
      brushText.textContent = i18n.t("masks.blendBrush");
      const brush = document.createElement("input");
      brush.type = "range";
      brush.min = "8";
      brush.max = "120";
      brush.value = "32";
      brushLabel.append(brushText, brush);

      const preview = document.createElement("canvas");
      preview.className = "inpaint-variant-manual-canvas";
      preview.width = plan.bbox.w;
      preview.height = plan.bbox.h;
      preview.style.touchAction = "none";
      const previewStage = document.createElement("div");
      previewStage.className = "inpaint-variant-canvas-stage";
      const brushCursor = document.createElement("div");
      brushCursor.className = "pc-reticle inpaint-manual-brush-cursor";
      const brushCircle = document.createElement("div");
      brushCircle.className = "pc-circle";
      brushCursor.appendChild(brushCircle);
      previewStage.append(preview, brushCursor);
      const previewContext = preview.getContext("2d");
      const selection = document.createElement("canvas");
      selection.width = plan.bbox.w;
      selection.height = plan.bbox.h;
      const selectionContext = selection.getContext("2d");
      const patchPreview = document.createElement("canvas");
      patchPreview.width = plan.bbox.w;
      patchPreview.height = plan.bbox.h;
      const patchContext = patchPreview.getContext("2d");
      if (!previewContext || !selectionContext || !patchContext) {
        ui.toast(i18n.t("masks.retryFailed"), "error");
        return;
      }

      const redraw = () => {
        patchContext.putImageData(
          composeBlend(
            plan,
            selectionContext.getImageData(0, 0, selection.width, selection.height),
          ),
          0,
          0,
        );
        previewContext.clearRect(0, 0, preview.width, preview.height);
        previewContext.drawImage(
          background,
          plan.bbox.x,
          plan.bbox.y,
          plan.bbox.w,
          plan.bbox.h,
          0,
          0,
          preview.width,
          preview.height,
        );
        previewContext.drawImage(patchPreview, 0, 0);
        previewContext.save();
        previewContext.globalAlpha = 0.32;
        previewContext.drawImage(selection, 0, 0);
        previewContext.restore();
      };

      let drawing = false;
      let lastPoint: { x: number; y: number } | null = null;
      let lastClientPosition: { x: number; y: number } | null = null;
      const updateBrushCursor = (clientX: number, clientY: number) => {
        const rect = previewStage.getBoundingClientRect();
        brushCursor.style.left = `${clientX - rect.left}px`;
        brushCursor.style.top = `${clientY - rect.top}px`;
        brushCursor.style.display = "block";
        const size = `${Number(brush.value)}px`;
        brushCircle.style.width = size;
        brushCircle.style.height = size;
        lastClientPosition = { x: clientX, y: clientY };
      };
      brush.addEventListener("input", () => {
        if (lastClientPosition) {
          updateBrushCursor(lastClientPosition.x, lastClientPosition.y);
        }
      });
      const getPoint = (event: PointerEvent) => {
        const rect = preview.getBoundingClientRect();
        return {
          x: Math.max(
            0,
            Math.min(
              preview.width,
              ((event.clientX - rect.left) / rect.width) * preview.width,
            ),
          ),
          y: Math.max(
            0,
            Math.min(
              preview.height,
              ((event.clientY - rect.top) / rect.height) * preview.height,
            ),
          ),
        };
      };
      const paint = (
        from: { x: number; y: number },
        to: { x: number; y: number },
      ) => {
        const rect = preview.getBoundingClientRect();
        const color = activeSource === 0 ? "#ff5454" : "#438fff";
        selectionContext.strokeStyle = color;
        selectionContext.fillStyle = color;
        selectionContext.lineWidth =
          Number(brush.value) * (preview.width / Math.max(1, rect.width));
        selectionContext.lineCap = "round";
        selectionContext.lineJoin = "round";
        selectionContext.beginPath();
        selectionContext.moveTo(from.x, from.y);
        selectionContext.lineTo(to.x, to.y);
        selectionContext.stroke();
        selectionContext.beginPath();
        selectionContext.arc(
          to.x,
          to.y,
          selectionContext.lineWidth / 2,
          0,
          Math.PI * 2,
        );
        selectionContext.fill();
        redraw();
      };
      preview.addEventListener("pointerdown", (event) => {
        if (event.button !== 0) return;
        event.preventDefault();
        updateBrushCursor(event.clientX, event.clientY);
        drawing = true;
        preview.setPointerCapture(event.pointerId);
        lastPoint = getPoint(event);
        paint(lastPoint, lastPoint);
      });
      preview.addEventListener("pointermove", (event) => {
        updateBrushCursor(event.clientX, event.clientY);
        if (!drawing || !lastPoint) return;
        const point = getPoint(event);
        paint(lastPoint, point);
        lastPoint = point;
      });
      preview.addEventListener("pointerenter", (event) => {
        updateBrushCursor(event.clientX, event.clientY);
      });
      preview.addEventListener("pointerleave", () => {
        if (!drawing) brushCursor.style.display = "none";
      });
      const stopDrawing = () => {
        drawing = false;
        lastPoint = null;
        if (lastClientPosition) {
          const rect = preview.getBoundingClientRect();
          const { x, y } = lastClientPosition;
          if (
            x < rect.left ||
            x > rect.right ||
            y < rect.top ||
            y > rect.bottom
          ) {
            brushCursor.style.display = "none";
          }
        }
      };
      preview.addEventListener("pointerup", stopDrawing);
      preview.addEventListener("pointercancel", stopDrawing);
      manualPanel.append(sourcePicker, brushLabel, previewStage);
      redraw();

      const backButton = makeButton(i18n.t("masks.blendBack"));
      backButton.addEventListener("click", () =>
        showChoice(firstIndex, secondIndex),
      );
      const applyButton = makeButton(
        i18n.t("masks.blendManualApply"),
        true,
      );
      applyButton.addEventListener("click", () => {
        void (async () => {
          setBusy(true);
          try {
            const ownership = selectionContext.getImageData(
              0,
              0,
              selection.width,
              selection.height,
            );
            const mask = await saveBlend(
              first,
              second,
              plan,
              composeBlend(plan, ownership),
            );
            await applyMask(mask);
          } catch (error) {
            setBusy(false);
            ui.toast(
              error instanceof Error
                ? error.message
                : i18n.t("masks.retryFailed"),
              "error",
            );
          }
        })();
      });
      footer.replaceChildren(backButton, applyButton, cancelButton);
    };

    blendButton.addEventListener("click", () => {
      if (selected.size !== 2) return;
      const [first, second] = Array.from(selected);
      showChoice(first, second);
    });
    cancelButton.addEventListener("click", close);
    showVariants();
    overlay.classList.add("show");
  });
}
