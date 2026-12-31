import type { PageLayer, Typography, TextStyleSpan } from "../../../../types";
import type { FitStatus } from "./font-fit";

const CJK_RE = /[\u3000-\u9fff\uf900-\ufaff\uff00-\uffef]/;
const SHAPE_FLOOR = 0.6;
const SHAPE_WIDTH_WEIGHT = 1;
const SHAPE_ASPECT_WEIGHT = 0.25;
const SHAPE_ORPHAN_WEIGHT = 0.5;
const SHAPE_NEIGHBOR_WEIGHT = 0.5;
const SHAPE_SIZE_WEIGHT = 0.5;
const SHAPE_NEIGHBOR_TOLERANCE = 0.35;
const SHAPE_MINIMUM_SIZE_RATIO = 0.9;
interface Preset { maxFont: number; minFont: number; widthUsageRatio: number; heightUsageRatio: number; fontScale: number }
function selectPreset(boxWidth: number, boxHeight: number, charCount: number): Preset {
  const big = boxWidth >= 150 && boxHeight >= 130 && boxWidth * boxHeight >= 30000;
  const preset = big && charCount <= 28
    ? { maxFont: 86, minFont: 10, widthUsageRatio: 0.85, heightUsageRatio: 0.78, fontScale: 0.95 }
    : big && charCount <= 55
      ? { maxFont: 82, minFont: 10, widthUsageRatio: 0.82, heightUsageRatio: 0.78, fontScale: 0.94 }
      : { maxFont: 76, minFont: 8, widthUsageRatio: 0.76, heightUsageRatio: 0.76, fontScale: 0.92 };
  const aspect = boxHeight / Math.max(1, boxWidth);
  if (aspect > 1.5) {
    const t = Math.min(1, (aspect - 1.5) / 1.5);
    return { ...preset, widthUsageRatio: preset.widthUsageRatio + t * (0.92 - preset.widthUsageRatio), heightUsageRatio: preset.heightUsageRatio - t * (preset.heightUsageRatio - 0.65) };
  }
  if (aspect < 0.7) {
    const t = Math.min(1, (0.7 - aspect) / 0.5);
    return { ...preset, widthUsageRatio: preset.widthUsageRatio + t * (0.9 - preset.widthUsageRatio), heightUsageRatio: preset.heightUsageRatio + t * (0.92 - preset.heightUsageRatio) };
  }
  return preset;
}

export interface LayoutInput {
  text: string;
  boxWidth: number;
  boxHeight: number;
  typography: Typography;
  spans?: TextStyleSpan[];
  wrapWidth?: number;
  fixedSize: number | null;
  usesBubbleWrap?: boolean;
}
export type MeasureFn = (text: string, size: number, typography: Typography) => number;
export interface LayoutResult {
  fontSize: number;
  lines: string[];
  fitStatus: FitStatus;
  cost: number;
}

export function layoutText(input: LayoutInput, measure: MeasureFn): LayoutResult {
  const { text, boxWidth, boxHeight, typography, spans } = input;
  const preset = selectPreset(boxWidth, boxHeight, text.replace(/[\s\n]/g, "").length);
  const sizeCap = input.fixedSize ?? preset.maxFont;
  const maxW = input.fixedSize !== null && input.wrapWidth !== undefined
    ? input.wrapWidth
    : boxWidth * preset.widthUsageRatio;
  const maxH = boxHeight * preset.heightUsageRatio;
  const lineHeightRatio = spans?.length ? 1.25 : 1;
  if (CJK_RE.test(text) && !/\s/.test(text)) {
    const lines = Array.from(text);
    const fontSize = input.fixedSize ?? Math.max(preset.minFont, Math.floor(preset.maxFont * preset.fontScale));
    return { fontSize, lines, fitStatus: "ok", cost: lines.length * fontSize * lineHeightRatio };
  }
  const spanMeasure = (value: string, offset: number, size: number): number => {
    if (!spans?.length) return measure(value, size, typography);
    let total = 0;
    for (let i = 0; i < value.length; i++) {
      const index = offset + i;
      const span = spans.find((item) => index >= item.start && index < item.end);
      const styled: Typography = {
        ...typography,
        fontFamily: span?.fontFamily ?? typography.fontFamily,
        fontSize: span?.fontSize ?? size,
        fontWeight: span?.fontWeight ?? typography.fontWeight,
        fontStyle: span?.fontStyle ?? typography.fontStyle,
      };
      total += measure(value[i], styled.fontSize ?? size, styled);
    }
    return total;
  };
  const roundedLayout = (cap: number): LayoutResult | null => {
    if (!input.usesBubbleWrap || input.fixedSize !== null) return null;
    const lower = Math.floor(cap * SHAPE_MINIMUM_SIZE_RATIO);
    const words = [...text.matchAll(/[^\s\n]+/g)].map((match) => ({ start: match.index!, end: match.index! + match[0].length, value: match[0] }));
    if (!words.length) return null;
    const candidates: LayoutResult[] = [];
    for (let size = cap; size >= lower; size--) {
      const maxLines = Math.floor(maxH / (size * lineHeightRatio));
      const explicitBreaks = (text.match(/\n/g) ?? []).length;
      for (let n = Math.max(1, explicitBreaks + 1); n <= maxLines; n++) {
        const shapes = Array.from({ length: n }, (_, i) => {
          const y = (2 * i + 1) / n - 1;
          return SHAPE_FLOOR + (1 - SHAPE_FLOOR) * Math.sqrt(1 - y * y);
        });
        const shapeSum = shapes.reduce((sum, value) => sum + value, 0);
        const totalTextWidth = words.reduce((sum, word) => sum + spanMeasure(word.value, word.start, size), 0);
        type State = { pos: number; lines: string[]; widths: number[]; widthCost: number; neighborCost: number; maxWidth: number; singleWordLast: boolean };
        let states: State[] = [{ pos: 0, lines: [], widths: [], widthCost: 0, neighborCost: 0, maxWidth: 0, singleWordLast: false }];
        for (let line = 0; line < n; line++) {
          const next = new Map<string, State>();
          for (const state of states) {
            if (state.pos >= words.length) continue;
            const start = state.lines.length ? state.lines.reduce((offset, value) => offset + value.length + 1, 0) : 0;
            for (let endWord = state.pos; endWord < words.length; endWord++) {
              const last = words[endWord];
              const value = text.slice(start, last.end);
              if (value.includes("\n")) break;
              const width = spanMeasure(value, start, size);
              if (width > maxW) break;
              const hasRequiredBreak = text.slice(last.end, words[endWord + 1]?.start ?? text.length).includes("\n");
              if (endWord + 1 < words.length && line === n - 1 && !hasRequiredBreak) continue;
              const target = shapes[line] * totalTextWidth / shapeSum;
              const widthCost = state.widthCost + ((width - target) / maxW) ** 2 / n;
              const neighborCost = state.neighborCost + (state.widths.length ? SHAPE_NEIGHBOR_WEIGHT * Math.max(0, Math.abs(width - state.widths[state.widths.length - 1]) / maxW - SHAPE_NEIGHBOR_TOLERANCE) : 0);
              const singleWordLast = endWord === state.pos;
              const nextState: State = { pos: endWord + 1, lines: [...state.lines, value], widths: [...state.widths, width], widthCost, neighborCost, maxWidth: Math.max(state.maxWidth, width), singleWordLast };
              const key = `${nextState.pos}|${width}|${nextState.maxWidth}|${singleWordLast ? 1 : 0}`;
              const previous = next.get(key);
              const pathCost = widthCost + neighborCost;
              const previousCost = previous ? previous.widthCost + previous.neighborCost : Infinity;
              if (!previous || pathCost < previousCost || (pathCost === previousCost && nextState.lines.join("\n") < previous.lines.join("\n"))) next.set(key, nextState);
              if (hasRequiredBreak) break;
            }
          }
          states = [...next.values()];
        }
        for (const state of states) {
          if (state.pos !== words.length || state.lines.length !== n) continue;
          const blockH = n * size * lineHeightRatio;
          const orphan = n > 1 && state.singleWordLast && state.lines[n - 1].trim().length <= 4 ? SHAPE_ORPHAN_WEIGHT : 0;
          const cost = SHAPE_WIDTH_WEIGHT * state.widthCost + SHAPE_ASPECT_WEIGHT * Math.abs(Math.log((blockH / Math.max(1, state.maxWidth)) / (maxH / maxW))) + orphan + state.neighborCost + SHAPE_SIZE_WEIGHT * (cap - size) / cap;
          candidates.push({ fontSize: size, lines: state.lines, fitStatus: "ok", cost });
        }
      }
    }
    candidates.sort((a, b) => a.cost - b.cost || b.fontSize - a.fontSize || a.lines.join("\n").localeCompare(b.lines.join("\n")));
    return candidates[0] ?? null;
  };
  const wrapParagraph = (paragraph: string, start: number, size: number): string[] => {
    if (!paragraph) return [""];
    const words = [...paragraph.matchAll(/[^\s]+/g)];
    if (!words.length) return [paragraph];
    const lines: string[] = [];
    let sourceStart = 0;
    let priorWordEnd = words[0].index! + words[0][0].length;
    for (let i = 0; i < words.length; i++) {
      const word = words[i];
      const wordStart = word.index!;
      const wordEnd = wordStart + word[0].length;
      const candidate = paragraph.slice(sourceStart, wordEnd);
      if (i > 0 && spanMeasure(candidate, start + sourceStart, size) > maxW) {
        const breakAt = priorWordEnd;
        lines.push(paragraph.slice(sourceStart, breakAt));
        sourceStart = breakAt + 1;
        const afterBreak = paragraph.slice(sourceStart, wordEnd);
        if (spanMeasure(afterBreak, start + sourceStart, size) > maxW && size <= preset.minFont) {
          let chunk = "";
          let chunkStart = sourceStart;
          for (const char of Array.from(afterBreak)) {
            if (chunk && spanMeasure(chunk + char, start + chunkStart, size) > maxW) {
              lines.push(chunk);
              chunkStart += chunk.length;
              chunk = char;
            } else chunk += char;
          }
          lines.push(chunk);
          sourceStart = wordEnd;
        }
      } else if (i === 0 && spanMeasure(word[0], start + wordStart, size) > maxW && size <= preset.minFont) {
        let chunk = "";
        let chunkStart = wordStart;
        for (const char of Array.from(word[0])) {
          if (chunk && spanMeasure(chunk + char, start + chunkStart, size) > maxW) {
            lines.push(chunk);
            chunkStart += chunk.length;
            chunk = char;
          } else chunk += char;
        }
        lines.push(chunk);
        sourceStart = wordEnd;
      }
      priorWordEnd = wordEnd;
    }
    if (sourceStart < paragraph.length) lines.push(paragraph.slice(sourceStart));
    return lines.length ? lines : [""];
  };
  const makeLines = (size: number): string[] => {
    const result: string[] = [];
    let offset = 0;
    for (const paragraph of text.split("\n")) {
      result.push(...wrapParagraph(paragraph, offset, size));
      offset += paragraph.length + 1;
    }
    return result.length ? result : [""];
  };
  const fits = (size: number): boolean => {
    const lines = makeLines(size);
    let offset = 0;
    const widths = lines.map((line) => {
      const index = text.indexOf(line, offset);
      const start = index < 0 ? offset : index;
      offset = start + line.length + 1;
      return spanMeasure(line, start, size);
    });
    return Math.max(0, ...widths) <= maxW && lines.length * size * lineHeightRatio <= maxH;
  };
  let found = preset.minFont;
  if (input.fixedSize !== null) found = input.fixedSize;
  else {
    for (let size = Math.min(preset.maxFont, sizeCap); size >= preset.minFont; size--) {
      if (fits(size)) { found = size; break; }
    }
  }
  const cap = input.fixedSize ?? Math.max(preset.minFont, Math.floor(found * preset.fontScale));
  const rounded = roundedLayout(cap);
  if (rounded) return rounded;
  const fontSize = cap;
  const lines = makeLines(fontSize);
  let offset = 0;
  const widths = lines.map((line) => {
    const foundAt = text.indexOf(line, offset);
    const lineOffset = foundAt < 0 ? offset : foundAt;
    offset = lineOffset + line.length + 1;
    return spanMeasure(line, lineOffset, fontSize);
  });
  const height = lines.length * fontSize * lineHeightRatio;
  const hasForcedBreak = fontSize <= preset.minFont && text.split(/\s+/).some((word) => measure(word, fontSize, typography) > maxW);
  const status: FitStatus = height <= maxH && Math.max(0, ...widths) <= maxW && !hasForcedBreak ? "ok" : "forced-minimum";
  return { fontSize, lines, fitStatus: status, cost: Math.max(0, ...widths) + height };
}

export function layoutVariants(input: LayoutInput, measure: MeasureFn): LayoutResult[] {
  const automatic = layoutText(input, measure);
  const bestByLineCount = new Map<number, LayoutResult>([[automatic.lines.length, automatic]]);
  const seen = new Set([automatic.lines.join("\\n")]);
  const fixed = { ...input, fixedSize: automatic.fontSize };
  const upper = input.wrapWidth ?? input.boxWidth * 0.98;
  const maxLineCount = Math.max(1, Math.floor(input.boxHeight * 0.98 / automatic.fontSize));
  for (let step = 1; step <= 24; step++) {
    const width = Math.max(4, upper * (1 - step / 25));
    const candidate = layoutText({ ...fixed, wrapWidth: width, usesBubbleWrap: false }, measure);
    const key = candidate.lines.join("\\n");
    if (seen.has(key) || candidate.lines.length > maxLineCount) continue;
    seen.add(key);
    const existing = bestByLineCount.get(candidate.lines.length);
    if (!existing || candidate.cost < existing.cost) bestByLineCount.set(candidate.lines.length, candidate);
  }
  const variants = [...bestByLineCount.entries()]
    .filter(([lineCount]) => lineCount !== automatic.lines.length)
    .map(([, result]) => result)
    .sort((a, b) => a.cost - b.cost);
  return [automatic, ...variants].slice(0, 6);
}

export function invalidateLayout(layer: PageLayer): void {
  layer.layoutVersion = 2;
  delete layer.layoutLines;
  if (layer.autoFit) layer.typography.fontSize = null;
}
