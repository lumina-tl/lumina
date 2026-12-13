/** Paint tool guard — isPaintTool + requireCleanup. */
import { state } from "../../../state";
import { ui } from "../../../ui";
import { canvas } from "../../index";
import { sidebar } from "../../../sidebar";
import * as i18n from "../../../i18n";
import type { Page } from "../../../../types";

let promptOpen = false;

export function isPaintTool(): boolean {
  const t = state.activeTool;
  return (
    t === "brush" || t === "clone-stamp" || t === "eraser" || t === "bucket" || t === "eyedropper"
  );
}

export function requireCleanup(page: Page | null): boolean {
  if (page && page.cleanupMask) return true;
  if (!page || promptOpen) return false;
  promptOpen = true;
  void ui
    .confirm({
      title: i18n.t("masks.createCleanupTitle"),
      message: i18n.t("masks.createCleanupMessage"),
      confirmText: i18n.t("masks.createCleanupConfirm"),
      type: "info",
    })
    .then((ok) => {
      if (ok && state.getActivePage() === page && !page.cleanupMask) {
        canvas.addCleanupMask();
        sidebar.setActiveTab("masks");
      }
    })
    .finally(() => {
      promptOpen = false;
    });
  return false;
}
