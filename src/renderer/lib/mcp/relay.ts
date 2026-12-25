import { state } from "../state";
import { models } from "../models";
import { translateSettings } from "../pipeline/translate";
import * as pageImages from "../project/page-images";

const ids = new WeakMap<object, string>();
let nextPageId = 1;
function pageId(page: object): string {
  let id = ids.get(page);
  if (!id) { id = `page-${nextPageId++}`; ids.set(page, id); }
  return id;
}

export function initMcpRelay(): void {
  window.lumina.onMcpRequest((request) => {
    void (async () => {
      try {
        if (request.method === "get_capabilities") {
          const list = await models.check();
          const translatorConfigured = !!translateSettings.load().provider;
                    return { version: (await window.lumina.getAppInfo()).version, models: list.map((m) => ({ id: m.id, ready: m.ready })), translator_configured: translatorConfigured, session: { enabled: true } };
        }
        if (request.method === "get_chapter_status") {
          return { pages: state.pages.map((p, index) => ({ page_id: pageId(p), index, name: p.fileName, size: [p.naturalWidth, p.naturalHeight], region_count: p.textDetections.length, pipeline: { detection: !!p._pipelineDetectionDone, ocr: !!p._pipelineOcrDone, translation: !!p._pipelineTranslationDone, inpaint: !!p._pipelineInpaintDone } })) };
        }
        if (request.method === "view_page") {
          const args = request.args as { page_id?: string; mode?: string };
          const page = state.pages.find((p) => args.page_id === pageId(p));
          if (!page) throw new Error("Unknown page_id");
          await pageImages.ensurePageImage(page);
          const canvas = document.createElement("canvas"); canvas.width = page.naturalWidth; canvas.height = page.naturalHeight;
          if (!page.image) throw new Error("Page image unavailable");
          canvas.getContext("2d")?.drawImage(page.image, 0, 0, page.naturalWidth, page.naturalHeight);
          const scale = Math.min(1, 1568 / Math.max(canvas.width, canvas.height));
          const output = document.createElement("canvas"); output.width = Math.max(1, Math.round(canvas.width * scale)); output.height = Math.max(1, Math.round(canvas.height * scale));
          output.getContext("2d")?.drawImage(canvas, 0, 0, output.width, output.height);
          return { content: [{ type: "image", data: output.toDataURL("image/png").split(",")[1], mimeType: "image/png" }] };
        }
        throw new Error("Unknown MCP method");
      } catch (error) {
        return { error: error instanceof Error ? error.message : String(error) };
      }
    })().then((result) => window.lumina.respondMcp(request.id, result));
  });
}
