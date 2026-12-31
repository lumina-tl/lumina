/** Konva.Text node factory — visual + interactive. */
import Konva from "konva";
import { state } from "../../../state";
import { canvas } from "../../index";
import type { PageLayer, Typography } from "../../../../types";
import { imgToStage } from "./shared";
import { CJK_RE, fitTextToBox, getTextWrapWidth, measureLineWidth, usesBubbleWrap, wordWrap } from "./font-fit";
import { layoutText } from "./layout";
import { resolveSpans } from "./spans";
import {
  getGradientAngle,
  getGradientStyle,
  konvaGradientColorStops,
  linearGradientPoints,
  resolveGradientStops,
} from "./gradient";
import { getStrokeDashArray, nodesToSvgPath } from "../pen/path-math";
import { adjustedImageSource, imageCompositeOperation, imageFlips } from "../../image-adjustments";

function verticalStartY(lh: number, totalH: number, va: Typography["verticalAlign"]): number {
  if (va === "top") return 0;
  if (va === "bottom") return Math.max(0, lh - totalH);
  return Math.max(0, (lh - totalH) / 2);
}

function makeRichTextGlyphsNode(
  layer: PageLayer,
  text: string,
  lw: number,
  lh: number,
  sr: number,
  imgFontSize: number,
  wrappedLines: string[],
): Konva.Shape {
  const typo: Typography = layer.typography;
  const resolved = resolveSpans(text, typo, layer.spans);

  return new Konva.Shape({
    name: "layer-text-glyphs",
    x: 0,
    y: 0,
    width: lw,
    height: lh,
    opacity: layer.opacity,
    listening: true,
    sceneFunc: function (context: Konva.Context) {
      const rawCtx = context._context;
      rawCtx.save();

      const lineHeight = imgFontSize * 1.25 * sr;
      const totalH = wrappedLines.length * lineHeight;
      const startY = verticalStartY(lh, totalH, typo.verticalAlign || "middle");

      let textOffset = 0;

      for (let li = 0; li < wrappedLines.length; li++) {
        const lineText = wrappedLines[li];
        const lineLen = lineText.length;
        const lineStart = textOffset;
        const lineEnd = lineStart + lineLen;

        const lineSegments: Array<{
          text: string;
          color: string;
          fontFamily: string | null;
          fontSize?: number | null;
          fontWeight: number;
          fontStyle: "normal" | "italic";
          width: number;
        }> = [];

        for (const span of resolved) {
          const segStart = Math.max(lineStart, span.start);
          const segEnd = Math.min(lineEnd, span.end);
          if (segStart < segEnd) {
            const segText = text.substring(segStart, segEnd);
            const fs = (span.fontSize || imgFontSize) * sr;
            const weight = span.fontWeight >= 700 ? "bold" : "normal";
            const font = `${span.fontStyle} ${weight} ${fs}px ${span.fontFamily || typo.fontFamily || "Arial, sans-serif"}`;
            rawCtx.font = font;
            const w = rawCtx.measureText(segText).width;
            lineSegments.push({
              text: segText,
              color: span.color,
              fontFamily: span.fontFamily,
              fontSize: span.fontSize,
              fontWeight: span.fontWeight,
              fontStyle: span.fontStyle,
              width: w,
            });
          }
        }

        const totalLineWidth = lineSegments.reduce(
          (acc, s) => acc + s.width,
          0,
        );

        let curX = 0;
        if (typo.align === "center") {
          curX = Math.max(0, (lw - totalLineWidth) / 2);
        } else if (typo.align === "right") {
          curX = Math.max(0, lw - totalLineWidth);
        }

        const baselineY = startY + li * lineHeight + lineHeight * 0.8;

        for (const seg of lineSegments) {
          const fs = (seg.fontSize || imgFontSize) * sr;
          const weight = seg.fontWeight >= 700 ? "bold" : "normal";
          const font = `${seg.fontStyle} ${weight} ${fs}px ${seg.fontFamily || typo.fontFamily || "Arial, sans-serif"}`;
          rawCtx.font = font;

          if (typo.outerGlowEnabled) {
            const opacity = Math.max(0, Math.min(1, typo.outerGlowOpacity ?? 0.75));
            const spread = Math.max(0, typo.outerGlowSpread ?? 2);
            const size = Math.max(0, typo.outerGlowSize ?? 12);
            if (opacity > 0 && size > 0) {
              rawCtx.save();
              rawCtx.shadowColor = typo.outerGlowColor || "#ffd36a";
              rawCtx.shadowBlur = size * sr;
              rawCtx.shadowOffsetX = 0;
              rawCtx.shadowOffsetY = 0;
              rawCtx.miterLimit = 2;
              rawCtx.shadowOffsetX = 0;
              rawCtx.shadowOffsetY = 0;
              rawCtx.globalAlpha *= opacity;
              rawCtx.shadowBlur = (size + spread) * sr;
              rawCtx.fillText(seg.text, curX, baselineY);
              rawCtx.restore();
            }
          }

          if (typo.strokeColor && typo.strokeWidth > 0) {
            rawCtx.strokeStyle = typo.strokeColor;
            rawCtx.lineWidth = typo.strokeWidth * sr;
            rawCtx.lineJoin = "round";
            rawCtx.strokeText(seg.text, curX, baselineY);
          }

          if (typo.gradientEnabled) {
            const stops = resolveGradientStops(typo);
            let gradient: CanvasGradient;
            if (getGradientStyle(typo) === "radial") {
              const cx = lw / 2;
              const cy = lh / 2;
              const radius = Math.max(lw, lh) / 2;
              gradient = rawCtx.createRadialGradient(cx, cy, 0, cx, cy, radius);
            } else {
              const pts = linearGradientPoints(lw, lh, getGradientAngle(typo));
              gradient = rawCtx.createLinearGradient(
                pts.start.x,
                pts.start.y,
                pts.end.x,
                pts.end.y,
              );
            }
            for (const stop of stops) {
              gradient.addColorStop(stop.offset, stop.color);
            }
            rawCtx.fillStyle = gradient;
          } else {
            rawCtx.fillStyle = seg.color;
          }
          rawCtx.fillText(seg.text, curX, baselineY);

          curX += seg.width;
        }

        textOffset = lineEnd + 1;
      }

      rawCtx.restore();
    },
  });
}

export function makeNode(layer: PageLayer, text: string): Konva.Group {
  const sr = canvas.getScaleRatio();
  const p = imgToStage(layer.bbox.x, layer.bbox.y);
  const lw = Math.max(4, layer.bbox.w * sr);
  const lh = Math.max(4, layer.bbox.h * sr);
  const typo: Typography = layer.typography;

  // Fit in IMAGE space (zoom-independent), then scale to stage
  let imgFontSize = typo.fontSize;
  const bubbleWrap = usesBubbleWrap(layer);
  if (imgFontSize === null) {
    if (layer.layoutVersion === 2 && bubbleWrap && !(CJK_RE.test(text) && !/\s/.test(text))) {
      const maxW = layer.wrapWidth ?? getTextWrapWidth(layer.bbox.w, layer.bbox.h, text, bubbleWrap);
      const fit = layoutText({ text, boxWidth: layer.bbox.w, boxHeight: layer.bbox.h, typography: typo, spans: layer.spans, wrapWidth: maxW, fixedSize: null, usesBubbleWrap: bubbleWrap }, measureLineWidth);
      imgFontSize = fit.fontSize;
      if (layer.wrapMode !== "box") layer.layoutLines = fit.lines;
      else delete layer.layoutLines;
      layer.fitStatus = fit.fitStatus;
    } else {
      const fit = fitTextToBox(text, layer.bbox.w, layer.bbox.h, typo);
      imgFontSize = fit.fontSize;
      layer.fitStatus = fit.fitStatus;
    }
    layer.typography.fontSize = imgFontSize; // persist fitted size
    layer.autoFit = true;
  }

  // Pre-wrap using IMAGE-space measurements so line breaks stay consistent
  // across zoom levels (Canvas2D measureText sub-pixel rounding varies with
  // rendered font size, causing Konva's own wrapping to shift on zoom).
  // The wrap policy is independent of whether the font size is automatic.
  const maxW =
    layer.wrapWidth ??
    getTextWrapWidth(layer.bbox.w, layer.bbox.h, text, bubbleWrap);
  const v2Layout = layer.layoutVersion === 2 && bubbleWrap && !(CJK_RE.test(text) && !/\s/.test(text))
    ? (typo.fontSize === null
      ? null
      : layoutText({ text, boxWidth: layer.bbox.w, boxHeight: layer.bbox.h, typography: typo, spans: layer.spans, wrapWidth: maxW, fixedSize: typo.fontSize }, measureLineWidth))
    : null;
  const wrappedLines = layer.layoutLines ?? v2Layout?.lines ?? wordWrap(text, imgFontSize, typo, maxW);
  const wrappedText = wrappedLines.join("\n");

  // Group + Rect + Text — mirrors the detection-group pattern so the
  // Transformer tracks the BOX (not the measured text) and the whole box
  // is hit-testable. The rect stays invisible — selection is shown by the
  // transformer's own border, so no duplicate outline appears.
  //
  // The group is rotated as a whole (box + glyphs together, Photoshop-style)
  // around its top-left corner; glyphs use verticalAlign inside the box.
  const group = new Konva.Group({
    name: "layer-text",
    layerId: layer.id,
    x: p.x,
    y: p.y,
    rotation: layer.typography.rotation || 0,
  });

  group.add(
    new Konva.Rect({
      name: "layer-text-box",
      width: lw,
      height: lh,
      fill: "transparent",
      cornerRadius: 2,
    }),
  );

  const hasSpans = layer.spans && layer.spans.length > 0;
  const glyphsNode = hasSpans
    ? makeRichTextGlyphsNode(
        layer,
        text,
        lw,
        lh,
        sr,
        imgFontSize,
        wrappedLines,
      )
    : new Konva.Text({
        name: "layer-text-glyphs",
        x: lw / 2,
        y: lh / 2,
        width: lw,
        height: lh,
        offsetX: lw / 2,
        offsetY: lh / 2,
        text: wrappedText,
        fontSize: imgFontSize * sr,
        fontFamily: typo.fontFamily || "Arial, sans-serif",
        fontStyle: typo.fontStyle,
        fontVariant: typo.fontWeight >= 700 ? "bold" : "normal",
        wrap: "none",
        align: typo.align,
        verticalAlign: typo.verticalAlign || "middle",
        fill: typo.gradientEnabled ? undefined : typo.color,
        ...(function () {
          if (!typo.gradientEnabled) {
            return {
              fillLinearGradientStartPoint: undefined,
              fillLinearGradientEndPoint: undefined,
              fillLinearGradientColorStops: undefined,
              fillRadialGradientStartPoint: undefined,
              fillRadialGradientEndPoint: undefined,
              fillRadialGradientStartRadius: undefined,
              fillRadialGradientEndRadius: undefined,
              fillRadialGradientColorStops: undefined,
            };
          }
          const colorStops = konvaGradientColorStops(
            resolveGradientStops(typo),
          );
          if (getGradientStyle(typo) === "radial") {
            const center = { x: lw / 2, y: lh / 2 };
            return {
              fillLinearGradientStartPoint: undefined,
              fillLinearGradientEndPoint: undefined,
              fillLinearGradientColorStops: undefined,
              fillRadialGradientStartPoint: center,
              fillRadialGradientEndPoint: center,
              fillRadialGradientStartRadius: 0,
              fillRadialGradientEndRadius: Math.max(lw, lh) / 2,
              fillRadialGradientColorStops: colorStops,
            };
          }
          const pts = linearGradientPoints(lw, lh, getGradientAngle(typo));
          return {
            fillLinearGradientStartPoint: pts.start,
            fillLinearGradientEndPoint: pts.end,
            fillLinearGradientColorStops: colorStops,
            fillRadialGradientStartPoint: undefined,
            fillRadialGradientEndPoint: undefined,
            fillRadialGradientStartRadius: undefined,
            fillRadialGradientEndRadius: undefined,
            fillRadialGradientColorStops: undefined,
          };
        })(),
        stroke: typo.strokeColor || undefined,
        strokeWidth: typo.strokeWidth * sr || 0,
        fillAfterStrokeEnabled: true,
        opacity: layer.opacity,
        listening: true,
      });

  if (!hasSpans && typo.outerGlowEnabled && glyphsNode instanceof Konva.Text) {
    const glowOpacity = Math.max(0, Math.min(1, typo.outerGlowOpacity ?? 0.75));
    const glowSpread = Math.max(0, typo.outerGlowSpread ?? 2) * sr;
    const glowSize = Math.max(0, typo.outerGlowSize ?? 12) * sr;
    if (glowOpacity > 0 && (glowSpread > 0 || glowSize > 0)) {
      group.add(
        glyphsNode.clone({
          name: "layer-text-glow",
          fill: typo.outerGlowColor || "#ffd36a",
          stroke: typo.outerGlowColor || "#ffd36a",
          strokeWidth: glowSpread * 2,
          shadowColor: typo.outerGlowColor || "#ffd36a",
          shadowBlur: glowSize,
          shadowOpacity: glowOpacity,
          shadowOffsetX: 0,
          shadowOffsetY: 0,
          opacity: layer.opacity,
          listening: false,
          perfectDrawEnabled: false,
        }),
      );
    }
  }

  if (layer.mirror) {
    glyphsNode.setAttrs({
      x: lw / 2,
      y: lh / 2,
      offsetX: lw / 2,
      offsetY: lh / 2,
      scaleX: layer.mirror === "horizontal" ? -1 : 1,
      scaleY: layer.mirror === "vertical" ? -1 : 1,
    });
  }
  group.add(glyphsNode);

  return group;
}

export function makeImageLayerNode(layer: PageLayer): Konva.Group {
  const sr = canvas.getScaleRatio();
  const p = imgToStage(layer.bbox.x, layer.bbox.y);
  const lw = Math.max(1, layer.bbox.w * sr);
  const lh = Math.max(1, layer.bbox.h * sr);

  const group = new Konva.Group({
    name: "layer-text",
    layerId: layer.id,
    x: p.x,
    y: p.y,
    rotation: layer.typography?.rotation || 0,
    opacity: layer.opacity ?? 1,
  });

  const imgSource = layer.imageCanvas as unknown;
  if (
    imgSource instanceof HTMLCanvasElement ||
    imgSource instanceof HTMLImageElement
  ) {
    const flips = imageFlips(layer);
    const kImg = new Konva.Image({
      name: "layer-image-content",
      image: adjustedImageSource(imgSource, layer.imageAdjustments),
      x: flips.x ? lw : 0,
      y: flips.y ? lh : 0,
      scaleX: flips.x ? -1 : 1,
      scaleY: flips.y ? -1 : 1,
      globalCompositeOperation: imageCompositeOperation(layer.blendMode),
      width: lw,
      height: lh,
      listening: true,
    });
    group.add(kImg);
  }

  // Hover outline indicator
  const outline = new Konva.Rect({
    name: "layer-image-outline",
    x: 0,
    y: 0,
    width: lw,
    height: lh,
    stroke: "#00bfff",
    strokeWidth: 1.5,
    dash: [4, 4],
    visible: false,
    listening: false,
  });
  group.add(outline);

  group.on("mouseenter", () => {
    if (state.activeTool === "select") {
      outline.visible(true);
      canvas.getLayer()?.batchDraw();
    }
  });
  group.on("mouseleave", () => {
    outline.visible(false);
    canvas.getLayer()?.batchDraw();
  });

  return group;
}

export function makeShapeLayerNode(layer: PageLayer): Konva.Group {
  const sr = canvas.getScaleRatio();
  const p = imgToStage(layer.bbox.x, layer.bbox.y);
  const lw = Math.max(1, layer.bbox.w * sr);
  const lh = Math.max(1, layer.bbox.h * sr);
  const style = layer.shapeStyle;

  const group = new Konva.Group({
    name: "layer-text",
    layerId: layer.id,
    x: p.x,
    y: p.y,
    rotation: layer.typography?.rotation || 0,
    opacity: layer.opacity ?? 1,
  });

  group.add(
    new Konva.Rect({
      name: "layer-text-box",
      x: 0,
      y: 0,
      width: lw,
      height: lh,
      fill: "transparent",
      listening: true,
    }),
  );

  const pathData = nodesToSvgPath(
    layer.pathNodes || [],
    layer.pathClosed !== false,
    layer.bbox.x,
    layer.bbox.y,
  );
  if (pathData) {
    const strokeWidth = style?.stroke ? (style.strokeWidth ?? 2) : 0;
    const lineCap = style?.lineCap ?? "round";
    const lineJoin = style?.lineJoin ?? "round";
    const dash = style?.stroke
      ? getStrokeDashArray(style.strokeDash, strokeWidth, lineCap)
      : [];
    group.add(
      new Konva.Path({
        name: "layer-shape-path",
        data: pathData,
        scaleX: sr,
        scaleY: sr,
        fill: style?.fill || undefined,
        stroke: style?.stroke || undefined,
        strokeWidth,
        hitStrokeWidth: style?.stroke ? Math.max(strokeWidth, 12 / sr) : 0,
        dash,
        lineJoin,
        lineCap,
        listening: true,
      }),
    );
  }

  return group;
}
