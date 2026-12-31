/** Map Lumina PageLayer → PSD editable text layer. */
import type { Layer } from "ag-psd";
import type { PageLayer } from "../../../types";
import {
  CJK_RE,
  fitTextToBox,
  getTextWrapWidth,
  usesBubbleWrap,
  wordWrap,
  measureLineWidth,
} from "../../canvas/tools/text/font-fit";
import { layoutText } from "../../canvas/tools/text/layout";
import { resolveSpans } from "../../canvas/tools/text/spans";
import { resolvePsFontStyle } from "./fonts";
import { bboxToTransform, bboxToBoxBounds } from "./transform";
import { resolveGradientStops } from "../../canvas/tools/text/gradient";

/** Parse hex color string → PSD {r, g, b} (0-255). */
function hexToRgb(hex: string): { r: number; g: number; b: number } {
  const h = hex.replace("#", "");
  const n = parseInt(
    h.length === 3 ? h[0] + h[0] + h[1] + h[1] + h[2] + h[2] : h,
    16,
  );
  return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255 };
}

/** Map Lumina align → PSD justification. */
function mapJustification(align: string): "left" | "center" | "right" {
  if (align === "right") return "right";
  if (align === "center") return "center";
  return "left";
}

/**
 * Convert a PageLayer to a PSD text layer descriptor.
 * Returns `null` if layer has no renderable text.
 */
export function mapLayerToPsdText(
  layer: PageLayer,
  offsetX = 0,
  offsetY = 0,
): Layer | null {
  const text = layer.translation || layer.source || "";
  if (!text) return null;

  const t = layer.typography;
  const bbox = layer.bbox;

  const bubbleWrap = usesBubbleWrap(layer);
  const maxW = layer.wrapWidth ?? getTextWrapWidth(bbox.w, bbox.h, text, bubbleWrap);
  const v2 = layer.layoutVersion === 2 && bubbleWrap && !(CJK_RE.test(text) && !/\s/.test(text));
  const autoLayout = v2 && t.fontSize === null
    ? layoutText({ text, boxWidth: bbox.w, boxHeight: bbox.h, typography: t, spans: layer.spans, wrapWidth: maxW, fixedSize: null, usesBubbleWrap: bubbleWrap }, measureLineWidth)
    : null;
  const fontSize = t.fontSize ?? autoLayout?.fontSize ?? fitTextToBox(text, bbox.w, bbox.h, t).fontSize;
  const lines = layer.layoutLines ?? autoLayout?.lines ?? (v2
    ? layoutText({ text, boxWidth: bbox.w, boxHeight: bbox.h, typography: t, spans: layer.spans, wrapWidth: maxW, fixedSize: fontSize }, measureLineWidth).lines
    : wordWrap(text, fontSize, t, maxW));
  const wrapped = lines.join("\r");
  const lineHeight = fontSize * (layer.spans?.length ? 1.25 : 1);
  const textHeight = lines.length * lineHeight;
  const verticalAlign = t.verticalAlign || "middle";
  const verticalOffset =
    verticalAlign === "top"
      ? 0
      : verticalAlign === "bottom"
        ? Math.max(0, bbox.h - textHeight)
        : Math.max(0, (bbox.h - textHeight) / 2);
  const transform = bboxToTransform(
    { ...bbox, rotation: t.rotation },
    offsetX,
    offsetY,
  );
  const rotation = (t.rotation * Math.PI) / 180;
  transform[4] -= Math.sin(rotation) * verticalOffset;
  transform[5] += Math.cos(rotation) * verticalOffset;
  const boxBounds = bboxToBoxBounds({ ...bbox, h: textHeight });
  // Build PSD text descriptor
  const psFont = resolvePsFontStyle(
    t.fontFamily,
    t.fontWeight,
    t.fontStyle === "italic",
  );
  const fillColor = hexToRgb(t.color);
  const hasStroke = !!t.strokeColor && t.strokeWidth > 0;

  const resolvedSpans = resolveSpans(text, t, layer.spans);
  const sourceIndices: number[] = [];
  let sourceCursor = 0;
  lines.forEach((line, lineIndex) => {
    for (let charIndex = 0; charIndex < line.length; charIndex++) {
      const sourceIndex = text.indexOf(line[charIndex], sourceCursor);
      const resolvedIndex = sourceIndex < 0 ? sourceCursor : sourceIndex;
      sourceIndices.push(resolvedIndex);
      sourceCursor = resolvedIndex + 1;
    }
    if (lineIndex < lines.length - 1) {
      sourceIndices.push(
        text[sourceCursor] === "\n"
          ? sourceCursor
          : Math.max(0, sourceCursor - 1),
      );
      if (text[sourceCursor] === "\n") sourceCursor++;
    }
  });
  const styleRuns: NonNullable<Layer["text"]>["styleRuns"] = [];
  if (layer.spans?.length) {
    let previousRunKey = "";
    for (const sourceIndex of sourceIndices) {
      const span =
        resolvedSpans.find(
          (item) => sourceIndex >= item.start && sourceIndex < item.end,
        ) || resolvedSpans[resolvedSpans.length - 1];
      const font = resolvePsFontStyle(
        span.fontFamily || t.fontFamily,
        span.fontWeight,
        span.fontStyle === "italic",
      );
      const runStyle = {
        font: { name: font.name },
        fontSize: span.fontSize || fontSize,
        autoLeading: false,
        leading: lineHeight,
        fillColor: hexToRgb(span.color),
        fillFlag: true,
        strokeFlag: false,
        fillFirst: true,
        fauxBold: font.fauxBold,
        fauxItalic: font.fauxItalic,
      };
      const lastRun = styleRuns[styleRuns.length - 1];
      const runKey = [
        font.name,
        runStyle.fontSize,
        span.color,
        font.fauxBold,
        font.fauxItalic,
      ].join("|");
      if (lastRun && runKey === previousRunKey) lastRun.length++;
      else styleRuns.push({ length: 1, style: runStyle });
      previousRunKey = runKey;
    }
  }

  const gradientStops = t.gradientEnabled ? resolveGradientStops(t) : [];
  const effects: NonNullable<Layer["effects"]> = {};
  if (hasStroke) {
    effects.stroke = [
      {
        present: true,
        showInDialog: true,
        enabled: true,
        size: { units: "Pixels", value: t.strokeWidth / 2 },
        position: "outside",
        fillType: "color",
        blendMode: "normal",
        opacity: 1,
        color: hexToRgb(t.strokeColor!),
      },
    ];
  }
  if (t.outerGlowEnabled) {
    const opacity = Math.max(0, Math.min(1, t.outerGlowOpacity ?? 0.75));
    const spread = Math.max(0, t.outerGlowSpread ?? 2);
    const size = Math.max(0, t.outerGlowSize ?? 12);
    if (opacity > 0 && size + spread > 0) {
      effects.outerGlow = {
        present: true,
        showInDialog: true,
        enabled: true,
        size: { units: "Pixels", value: size + spread },
        choke: { units: "Pixels", value: spread },
        color: hexToRgb(t.outerGlowColor || "#ffd36a"),
        opacity,
        source: "edge",
        blendMode: "screen",
      };
    }
  }
  if (gradientStops.length > 0) {
    effects.gradientOverlay = [
      {
        present: true,
        showInDialog: true,
        enabled: true,
        blendMode: "normal",
        opacity: 1,
        align: true,
        scale: 100,
        reverse: false,
        type:
          t.gradientStyle === "radial"
            ? "radial"
            : t.gradientStyle === "reflected"
              ? "reflected"
              : "linear",
        angle: t.gradientAngle ?? 90,
        gradient: {
          name: "Lumina Text Gradient",
          type: "solid",
          smoothness: 100,
          colorStops: gradientStops.map((stop) => ({
            color: hexToRgb(stop.color),
            location: Math.round(stop.offset * 4096),
            midpoint: 50,
          })),
          opacityStops: [
            { opacity: 1, location: 0, midpoint: 50 },
            { opacity: 1, location: 4096, midpoint: 50 },
          ],
        },
      },
    ];
  }

  const layerText: Layer = {
    name:
      layer.type === "text-dialogue"
        ? `Text: ${text.slice(0, 20)}`
        : `Free: ${text.slice(0, 20)}`,
    top: offsetY + bbox.y,
    left: offsetX + bbox.x,
    bottom: offsetY + bbox.y + bbox.h,
    right: offsetX + bbox.x + bbox.w,
    opacity: layer.opacity,
    hidden: !layer.visible,
    text: {
      text: wrapped,
      transform,
      antiAlias: "smooth",
      shapeType: "box",
      style: {
        font: { name: psFont.name },
        fontSize: fontSize,
        fillColor,
        fillFlag: true,
        strokeFlag: false,
        fillFirst: true,
        fauxBold: psFont.fauxBold,
        fauxItalic: psFont.fauxItalic,
        horizontalScale: 1,
        verticalScale: 1,
        autoLeading: false,
        leading: lineHeight,
        tracking: 0,
        autoKerning: true,
        baselineShift: 0,
        ligatures: true,
      },
      styleRuns: styleRuns.length ? styleRuns : undefined,
      paragraphStyle: {
        justification: mapJustification(t.align),
      },
      boxBounds,
      bounds: {
        top: { units: "Pixels", value: offsetY + bbox.y },
        left: { units: "Pixels", value: offsetX + bbox.x },
        bottom: { units: "Pixels", value: offsetY + bbox.y + bbox.h },
        right: { units: "Pixels", value: offsetX + bbox.x + bbox.w },
      },
      boundingBox: {
        top: { units: "Pixels", value: offsetY + bbox.y },
        left: { units: "Pixels", value: offsetX + bbox.x },
        bottom: { units: "Pixels", value: offsetY + bbox.y + bbox.h },
        right: { units: "Pixels", value: offsetX + bbox.x + bbox.w },
      },
    },
    effects: Object.keys(effects).length ? effects : undefined,
  };

  return layerText;
}
