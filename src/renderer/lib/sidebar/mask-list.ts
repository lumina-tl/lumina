/** Mask list panel — opacity, visibility, delete per inpaint patch. */
import * as i18n from "../i18n";
import { canvas } from "../canvas/index";
import { history } from "../history";
import { state } from "../state";
import { sidebar } from "../sidebar";
import { tools } from "../ui/tools";
import { ui } from "../ui";
import { contextMenu } from "../ui/context-menu";
import {
  enterMaskEditMode,
  exitMaskEditMode,
} from "../canvas/tools/paint/mask-edit";
import type { Page, InpaintMask } from "../../types";
import { esc } from "./_esc";
import * as storage from "../storage";
import { selectedReady } from "../models/selection";
import { settings } from "../settings";

/** Convert a Windows path to a loadable file:// URL */
function fileUrl(p: string): string {
  let norm = p.replace(/\\/g, "/");
  if (!norm.startsWith("/")) norm = "/" + norm;
  return "file://" + encodeURI(norm).replace(/#/g, "%23").replace(/\?/g, "%3F");
}

export function maskListHTML(page: Page | null): string {
  if (!page)
    return (
      '<div class="field-readonly">' + i18n.t("sidebar.noMasks") + "</div>"
    );

  let html = "";
  page.inpaintMasks.forEach(function (m, i) {
    html += maskRowHTML(page, m, i);
  });
  // Cleanup raster layer row (brush/eraser/bucket) — or the Add button when
  // it doesn't exist yet. Both always render, even with zero inpaint patches.
  if (page.cleanupMask) html += cleanupRowHTML(page);
  else html += addMaskHTML();
  return html;
}

/** "+ Add mask" — creates the empty Cleanup raster layer (one snapshot). */
function addMaskHTML(): string {
  return (
    '<button class="mask-add-btn" id="mask-add" data-action="add-cleanup">' +
    '<i data-lucide="plus"></i><span>' +
    esc(i18n.t("masks.addMask")) +
    "</span></button>"
  );
}

function cleanupRowHTML(page: Page): string {
  const mask = page.cleanupMask!;
  const pct = Math.round(mask.opacity * 100);
  const selected = page._selectedMaskId === mask.id;
  return (
    '<div class="layer-row' +
    (selected ? " selected" : "") +
    '" data-cleanup-id="' +
    esc(mask.id) +
    '">' +
    '<div class="layer-row-main">' +
    '<i data-lucide="brush" class="layer-icon"></i>' +
    '<div class="layer-name-wrap">' +
    '<span class="layer-name">' +
    esc(i18n.t("masks.cleanup")) +
    "</span>" +
    (selected
      ? '<div class="mask-opacity-line">' +
        '<span class="mask-opacity-label">' +
        esc(i18n.t("masks.opacity")) +
        "</span>" +
        '<input type="range" class="cleanup-opacity" min="0" max="100" value="' +
        pct +
        '">' +
        '<span class="mask-opacity-value">' +
        pct +
        "%</span>" +
        "</div>" +
        '<div class="cleanup-actions">' +
        '<button class="det-btn" data-action="clear" title="' +
        esc(i18n.t("masks.clear")) +
        '"><i data-lucide="eraser"></i></button>' +
        '<button class="det-btn det-btn-danger" data-action="delete" title="' +
        esc(i18n.t("masks.delete")) +
        '"><i data-lucide="trash-2"></i></button>' +
        "</div>"
      : "") +
    "</div>" +
    '<button class="layer-eye" data-action="toggle-visible" title="' +
    esc(i18n.t("layers.toggleVisible")) +
    '">' +
    (mask.visible
      ? '<i data-lucide="eye"></i>'
      : '<i data-lucide="eye-off"></i>') +
    "</button>" +
    "</div>" +
    "</div>"
  );
}

function maskRowHTML(page: Page, mask: InpaintMask, idx: number): string {
  const pct = Math.round(mask.opacity * 100);
  const selected = page._selectedMaskId === mask.id;
  return (
    '<div class="layer-row' +
    (selected ? " selected" : "") +
    '" data-mask-id="' +
    esc(mask.id) +
    '">' +
    '<div class="layer-row-main">' +
    '<span class="layer-index">' +
    (idx + 1) +
    "</span>" +
    '<img class="mask-thumb" src="' +
    esc(fileUrl(mask.imagePath)) +
    '" alt="">' +
    '<div class="layer-name-wrap">' +
    '<span class="layer-name">' +
    esc(
      mask.kind === "generative-fill"
        ? i18n.t("masks.generativeFillName", {
            index:
              page.inpaintMasks
                .slice(0, idx + 1)
                .filter((item) => item.kind === "generative-fill").length,
          })
        : i18n.t("masks.name", {
            index: page.inpaintMasks
              .slice(0, idx + 1)
              .filter((item) => item.kind !== "generative-fill").length,
          }),
    ) +
    "</span>" +
    (selected
      ? '<div class="mask-opacity-line">' +
        '<span class="mask-opacity-label">' +
        esc(i18n.t("masks.opacity")) +
        "</span>" +
        '<input type="range" class="mask-opacity" min="0" max="100" value="' +
        pct +
        '">' +
        '<span class="mask-opacity-value">' +
        pct +
        "%</span>" +
        "</div>"
      : "") +
    "</div>" +
    '<div class="detection-actions">' +
    '<button class="det-btn mask-edit-btn' +
    (state.editingMaskId === mask.id ? " active" : "") +
    '" title="' +
    esc(i18n.t("masks.edit")) +
    '"><i data-lucide="pencil"></i></button>' +
    '<button class="det-btn det-btn-danger" data-action="delete" title="' +
    esc(i18n.t("masks.delete")) +
    '"><i data-lucide="trash-2"></i></button>' +
    "</div>" +
    '<button class="layer-eye" data-action="toggle-visible" title="' +
    esc(i18n.t("layers.toggleVisible")) +
    '">' +
    (mask.visible
      ? '<i data-lucide="eye"></i>'
      : '<i data-lucide="eye-off"></i>') +
    "</button>" +
    "</div>" +
    "</div>"
  );
}

export function wireMaskEvents(): void {
  const page = state.getActivePage();
  const items = document.querySelectorAll<HTMLElement>(
    ".layer-row[data-mask-id]",
  );
  items.forEach(function (el) {
    el.addEventListener("contextmenu", function (event) {
      event.preventDefault();
      event.stopPropagation();
      const id = el.getAttribute("data-mask-id") as string;
      if (!page) return;
      page._selectedMaskId = id;
      sidebar.render();
      contextMenu.show(event.clientX, event.clientY, [
        {
          label:
            page.inpaintMasks.find((mask) => mask.id === id)?.kind ===
            "generative-fill"
              ? i18n.t("masks.regenerateFill")
              : i18n.t("masks.retryInpaint"),
          action: () => {
            const mask = page.inpaintMasks.find((item) => item.id === id);
            if (mask?.kind === "generative-fill") {
              if (
                storage.getItem("generative-fill-mode") !== "cloudflare" &&
                !selectedReady("generative_fill")
              ) {
                settings.open("generative-fill");
                return;
              }
              void import("../pipeline/generative-fill")
                .then(({ generativeFill }) =>
                  generativeFill.regenerate(mask.id, mask.prompt ?? ""),
                )
                .catch((error: unknown) => {
                  ui.toast(
                    error instanceof Error
                      ? error.message
                      : i18n.t("generativeFill.failed"),
                    "error",
                  );
                });
            } else {
              void import("../pipeline/inpaint")
                .then(({ inpaint }) => inpaint.retryMask(id))
                .catch((error: unknown) => {
                  ui.toast(
                    error instanceof Error
                      ? error.message
                      : i18n.t("masks.retryFailed"),
                    "error",
                  );
                });
            }
          },
        },
      ]);
    });
    el.addEventListener("click", function (e) {
      const target = e.target as HTMLElement;
      const id = el.getAttribute("data-mask-id") as string;
      const edit = target.closest(".mask-edit-btn") as HTMLButtonElement | null;
      const btn = target.closest(".det-btn") as HTMLButtonElement | null;
      const eye = target.closest(".layer-eye") as HTMLButtonElement | null;

      if (edit) {
        e.stopPropagation();
        if (state.editingMaskId === id) exitMaskEditMode();
        else enterMaskEditMode(id);
        return;
      }
      if (eye) {
        e.stopPropagation();
        canvas.toggleMaskVisible(id);
        return;
      }
      if (btn) {
        e.stopPropagation();
        canvas.deleteMask(id);
        return;
      }
      // Click on the row toggles the expanded options (opacity + delete)
      if (target.closest(".mask-opacity")) return;
      if (page) {
        const nextId = page._selectedMaskId === id ? null : id;
        page._selectedMaskId = nextId;
        if (state.editingMaskId) {
          if (nextId) enterMaskEditMode(nextId);
          else exitMaskEditMode();
          return;
        }
        sidebar.render();
      }
    });
    el.addEventListener("dblclick", function (e) {
      const target = e.target as HTMLElement;
      if (target.closest(".mask-opacity, .det-btn, .layer-eye")) return;
      const id = el.getAttribute("data-mask-id") as string;
      enterMaskEditMode(id);
    });
  });

  // Opacity slider: live preview on input, history snapshot on release
  document
    .querySelectorAll<HTMLInputElement>(".mask-opacity")
    .forEach(function (r) {
      const sync = function (): void {
        const row = r.closest(".layer-row") as HTMLElement | null;
        if (!row) return;
        const id = row.getAttribute("data-mask-id") as string;
        canvas.setMaskOpacity(id, parseInt(r.value, 10) / 100);
        const val = row.querySelector<HTMLElement>(".mask-opacity-value");
        if (val) val.textContent = r.value + "%";
      };
      r.addEventListener("input", sync);
      r.addEventListener("change", function () {
        sync();
        history.snapshot();
      });
    });

  // ── Cleanup raster layer row ──
  const addBtn = document.getElementById("mask-add");
  if (addBtn) {
    addBtn.addEventListener("click", function () {
      canvas.addCleanupMask();
    });
  }

  document
    .querySelectorAll<HTMLElement>(".layer-row[data-cleanup-id]")
    .forEach(function (el) {
      el.addEventListener("click", function (e) {
        const target = e.target as HTMLElement;
        const id = el.getAttribute("data-cleanup-id") as string;
        const btn = target.closest(".det-btn") as HTMLButtonElement | null;
        const eye = target.closest(".layer-eye") as HTMLButtonElement | null;
        if (eye) {
          e.stopPropagation();
          canvas.toggleCleanupVisible();
          return;
        }
        if (btn) {
          e.stopPropagation();
          const action = btn.getAttribute("data-action");
          if (action === "clear") canvas.clearCleanupMask();
          else canvas.deleteCleanupMask();
          return;
        }
        if (target.closest(".cleanup-opacity")) return;
        if (page) {
          page._selectedMaskId = page._selectedMaskId === id ? null : id;
          sidebar.render();
        }
      });
    });

  document
    .querySelectorAll<HTMLInputElement>(".cleanup-opacity")
    .forEach(function (r) {
      const sync = function (): void {
        canvas.setCleanupOpacity(parseInt(r.value, 10) / 100);
        const val = r
          .closest(".layer-row")!
          .querySelector<HTMLElement>(".mask-opacity-value");
        if (val) val.textContent = r.value + "%";
      };
      r.addEventListener("input", sync);
      r.addEventListener("change", function () {
        sync();
        history.snapshot();
      });
    });
}
