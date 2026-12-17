/** Map Lumina PageLayer → PSD editable text layer. */
import type { Layer } from "ag-psd";
import type { PageLayer } from "../../../types";
import {
  fitTextToBox,
  selectPreset,
  wordWrap,
} from "../../canvas/tools/text/font-fit";
import { resolveSpans } from "../../canvas/tools/text/spans";
import { resolvePsFont } from "./fonts";
import { bboxToTransform, bboxToBoxBounds } from "./transform";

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

  const wasAutoFit = layer.autoFit ?? t.fontSize === null;
  let fontSize = t.fontSize;
  if (fontSize === null) {
    const fit = fitTextToBox(text, bbox.w, bbox.h, t);
    fontSize = fit.fontSize;
  }

  const chars = text.replace(/[\s\n]/g, "").length;
  const preset = selectPreset(bbox.w, bbox.h, chars);
  const maxW = wasAutoFit
    ? bbox.w * preset.widthUsageRatio
    : Math.max(4, bbox.w * 0.98);
  const lines = t.rotation
    ? text.split("\n")
    : wordWrap(text, fontSize, t, maxW);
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
  const transform = bboxToTransform(bbox, offsetX, offsetY);
  const rotation = ((bbox.rotation || 0) * Math.PI) / 180;
  transform[4] -= Math.sin(rotation) * verticalOffset;
  transform[5] += Math.cos(rotation) * verticalOffset;
  const boxBounds = bboxToBoxBounds({ ...bbox, h: textHeight });
  // Build PSD text descriptor
  const psFont = resolvePsFont(
    t.fontFamily,
    t.fontWeight,
    t.fontStyle === "italic",
  );
  const fillColor = hexToRgb(t.color);

  const styleRuns =
    layer.spans && layer.spans.length > 0
      ? resolveSpans(text, t, layer.spans).map((span) => ({
          length: span.text.length,
          style: {
            font: {
              name: resolvePsFont(
                span.fontFamily || t.fontFamily,
                span.fontWeight,
                span.fontStyle === "italic",
              ),
            },
            fontSize: span.fontSize || fontSize,
            autoLeading: false,
            leading: fontSize * 1.25,
            fillColor: hexToRgb(span.color),
            fauxBold: false,
            fauxItalic: false,
          },
        }))
      : undefined;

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
        font: { name: psFont },
        fontSize: fontSize,
        fillColor,
        fauxBold: false,
        fauxItalic: false,
        horizontalScale: 1,
        verticalScale: 1,
        autoLeading: false,
        leading: lineHeight,
        tracking: 0,
        autoKerning: true,
        baselineShift: 0,
        ligatures: true,
      },
      styleRuns,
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
  };

  return layerText;
}
