import type { Page } from "../../types";
import { ensureDialogueLayerForTextIdx, alignDialogueLayerToDet } from "../canvas/detection/selection";
import { normalizeAutoText } from "./text-norm";
import { models } from "../models";
import type { DetectResult, OcrResult } from "../../types";
import type { TranslateConfig } from "./translate";
import { reflowVerticalLayerBbox } from "../canvas/tools/text/vertical-reflow";

export async function detectPageCore(page: Page): Promise<DetectResult> {
  const result = await window.lumina.apiPost<DetectResult>("/detect", { imagePath: page.filePath, model: models.selectedModel("detect") || "rtdetr" });
  if (!result || result.error) throw new Error(result?.detail || "Detection failed");
  return result;
}

export async function detectMcpPageCore(page: Page): Promise<DetectResult> {
  if (page.textDetections.length || page.layers.some((layer) => layer.type === "text-dialogue" || layer.type === "text-free")) {
    throw new Error("Detection refused: page already has regions or text layers");
  }
  return detectPageCore(page);
}

export async function ocrPageCore(page: Page, indices: number[], modelId?: string, onProgress?: (current: number, total: number) => void): Promise<OcrResult[]> {
  const selected = indices.map((index) => ({ index, detection: page.textDetections[index], id: page.textDetections[index]?.id })).filter((item) => item.detection);
  const originalDetections = selected.map(({ detection }) => ({ detection, text: detection.text, source: page.layers.find((layer) => layer.detectionId === detection.id)?.source }));
  if (!selected.length) return [];
  const result = await window.lumina.apiPostStream<{ results?: OcrResult[]; detail?: string }>("/ocr/stream", { imagePath: page.filePath, boxes: selected.map(({ detection }) => detection.bbox), model: modelId || models.selectedModel("ocr") || "manga_ocr" }, (progress) => onProgress?.(progress.current, progress.total || selected.length));
  if (!result?.results) throw new Error(result?.detail || "OCR failed");
  if (selected.length !== indices.length || selected.some(({ index, detection, id }) => page.textDetections[index] !== detection || page.textDetections[index]?.id !== id)) throw new Error("OCR cancelled because page regions changed during the request");
  for (const { detection, text, source } of originalDetections) {
    detection.text = text;
    const layer = page.layers.find((candidate) => candidate.detectionId === detection.id);
    if (layer) layer.source = source;
  }
  for (const item of result.results) {
    const original = selected[item.index];
    if (!original) continue;
    original.detection.text = normalizeAutoText(item.text || "");
    const layer = ensureDialogueLayerForTextIdx(page, original.index);
    if (layer) { layer.source = original.detection.text; alignDialogueLayerToDet(page, original.index); }
  }
  page._pipelineOcrDone = true;
  return result.results;
}

export async function translatePageCore(page: Page, config: TranslateConfig, previousPageLines: string[] = []): Promise<Array<{ regionId: string; text: string }>> {
  const detections = page.textDetections.filter((detection) => !!detection.text?.trim());
  if (!detections.length) return [];
  const context: string[] = previousPageLines.length ? [`[Previous page: ${previousPageLines.join(" / ")}]`] : [];
  const previousLines = detections.map((detection) => {
    const line = context.join(" / ");
    context.push(detection.translated || detection.text || "");
    return line;
  });
  const result = await window.lumina.apiPost<{ results?: Array<{ index: number; text: string }>; detail?: string }>("/translate", {
    texts: detections.map((detection) => detection.text),
    previousLines,
    types: detections.map((detection) => detection.type || ""),
    config,
  });
  if (!result?.results || !result.results.length || result.results.length !== detections.length || result.results.some((item) => !item.text?.trim()) || detections.some((_detection, index) => !result.results?.some((item) => item.index === index))) {
    throw new Error(result?.detail || "The translation provider returned empty text. Check the selected model and API settings.");
  }
  result.results.forEach((item) => {
    const detection = detections[item.index];
    if (!detection) return;
    detection.translated = normalizeAutoText(item.text || "") || detection.text || "";
    const layer = ensureDialogueLayerForTextIdx(page, page.textDetections.indexOf(detection));
    if (layer) { layer.translation = detection.translated; reflowVerticalLayerBbox(layer, page); }
  });
  page._pipelineTranslationDone = true;
  return result.results.map((item) => ({ regionId: detections[item.index]?.id ?? "", text: item.text }));
}
