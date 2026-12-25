import { state } from "../state";
import { models } from "../models";
import { translateSettings } from "../pipeline/translate";
import * as pageImages from "../project/page-images";
import { detectMcpPageCore, translatePageCore } from "../pipeline/mcp-cores";
import { history } from "../history";
import { canvas } from "../canvas/index";
import { sidebar } from "../sidebar";
import { ensureDialogueLayers } from "../canvas/detection/selection";
import { sortReadingOrder } from "../utils/reading-order";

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
          const [readiness, config] = await Promise.all([window.lumina.getMcpReadiness(translateSettings.load().provider), Promise.resolve(translateSettings.load())]);
          const mode = window.localStorage.getItem("generative-fill-mode") ?? "off";
          return {
            version: (await window.lumina.getAppInfo()).version,
            detect: list.some((model) => model.kind === "detection" && model.ready),
            ocr: list.some((model) => model.kind === "ocr" && model.ready),
            inpaint: Object.fromEntries(list.filter((model) => model.kind === "inpaint").map((model) => [model.id, model.ready])),
            generative_fill: { local: list.some((model) => model.kind === "generative_fill" && model.ready), cloud: readiness.cloudflare },
            translator_configured: readiness.translation,
            session: { source: config.provider, target_language: config.targetLang, generative_fill: mode },
          };
        }
        if (request.method === "get_chapter_status") {
          return { pages: state.pages.map((p, index) => ({ page_id: pageId(p), index, name: p.fileName, size: [p.naturalWidth, p.naturalHeight], region_count: p.textDetections.length, pipeline: { detection: !!p._pipelineDetectionDone, ocr: !!p._pipelineOcrDone, translation: !!p._pipelineTranslationDone, inpaint: !!p._pipelineInpaintDone }, agent: p.agent ?? null })) };
        }
        if (request.method === "translate_regions") {
          const args = request.args as { page_id?: string };
          const page = state.pages.find((candidate) => args.page_id === pageId(candidate));
          if (!page) throw new Error("Unknown page_id");
          const result = await translatePageCore(page, await translateSettings.loadWithSecrets());
          history.snapshotPage(page);
          if (state.getActivePage() === page) { canvas.render(); sidebar.render(); }
          return result;
        }
        if (request.method === "detect_page") {
          const args = request.args as { page_id?: string };
          const page = state.pages.find((candidate) => args.page_id === pageId(candidate));
          if (!page) throw new Error("Unknown page_id");
          const result = await detectMcpPageCore(page);
          const nextId = Math.max(0, ...state.pages.flatMap((item) => item.textDetections.map((detection) => Number(detection.id.match(/^text-(\d+)$/)?.[1] ?? -1)))) + 1;
          page.textDetections = sortReadingOrder((result.textDetections || []).map((detection, index) => ({ ...detection, id: `text-${nextId + index}`, status: "auto" as const, confidence: detection.confidence || 0 })));
          page.maskPath = result.maskPath ?? null;
          page._pipelineDetectionDone = true;
          page._pipelineOcrDone = false;
          page._pipelineTranslationDone = false;
          page._pipelineInpaintDone = false;
          page.layers = page.layers.filter((layer) => layer.type !== "text-dialogue");
          ensureDialogueLayers(page);
          history.snapshotPage(page);
          if (state.getActivePage() === page) { canvas.render(); sidebar.render(); }
          return { region_count: page.textDetections.length };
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
