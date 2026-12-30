/** Export modal — thumbnail sidebar, preview, page info. */
import { state } from "../state";
import { finishPerspectiveEdit } from "../canvas/tools/text/perspective-editor";
import * as i18n from "../i18n";
import { ui } from "../ui";
import type { Page } from "../../types";
import { st } from "./state";
import { buildModal } from "./modal";
import { ensureLayerImages } from "./render";

async function _open(pages: Page[]): Promise<void> {
  finishPerspectiveEdit();
  if (!pages.length) {
    ui.toast(i18n.t("export.noPages"), "warn");
    return;
  }
  for (const page of pages) {
    try {
      await ensureLayerImages(page);
    } catch {
      // Keep missing assets visible in the export list so the user can remove those pages.
    }
  }
  st.order = pages.slice();
  const sourceFolderName = pages[0].sourceFolderName;
  st.folderName =
    sourceFolderName &&
    pages.every((page) => page.sourceFolderName === sourceFolderName)
      ? sourceFolderName
      : "";
  st.imageFormat = "png";
  st.container = "none";
  st.quality = 92;
  st.selIdx = 0;
  buildModal();
}

/** Export the currently open page only. */
export function open(): void {
  const active = state.getActivePage();
  _open(active ? [active] : []);
}

/** Export every page in the project. */
export function openAll(): void {
  _open(state.pages.slice());
}

/** Save recognized dialogue text in page and layer order. */
export async function exportOcrText(): Promise<void> {
  finishPerspectiveEdit();
  const content = state.pages
    .map((page) => {
      const dialogueLayers = page.layers
        .filter((layer) => layer.type === "text-dialogue")
      const entries = dialogueLayers.length
        ? dialogueLayers.map((layer) => ({
            source: layer.source || "",
            translation: layer.translation || "",
          }))
        : page.textDetections.map((d) => ({
            source: d.text || "",
            translation: d.translated || "",
          }));
      const dialogue = entries
        .map(({ source: rawSource, translation: rawTranslation }) => {
          const source = rawSource.trim();
          const translation = rawTranslation.trim();
          if (!source && !translation) return "";
          if (!translation) return source;
          return `${i18n.t("export.originalText")}: ${source}\n${i18n.t("export.translatedText")}: ${translation}`;
        })
        .filter(Boolean);
      return dialogue.length
        ? `${page.fileName}\n${dialogue.join("\n\n")}`
        : "";
    })
    .filter(Boolean)
    .join("\n\n");

  if (!content) {
    ui.toast(i18n.t("export.ocrEmpty"), "warn");
    return;
  }

  const result = await window.lumina.exportOcrText(content);
  if (!result.canceled) ui.toast(i18n.t("export.ocrDone"), "success", 3000);
}
