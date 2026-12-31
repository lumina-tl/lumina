import type { PageLayer } from "../../../../types";
import { fitTextToBox, getTextWrapWidth, measureLineWidth, usesBubbleWrap, wordWrap } from "./font-fit";
import { layoutText } from "./layout";
import { resolveSpans } from "./spans";

export function fitBoxToText(layer: PageLayer): boolean {
  const text = layer.translation || layer.source || "";
  if (!text) return false;
  const typo = layer.typography;
  const wrapW = layer.wrapWidth ?? getTextWrapWidth(layer.bbox.w, layer.bbox.h, text, usesBubbleWrap(layer));
  const v2 = layer.layoutVersion === 2;
  const layout = v2 ? layoutText({ text, boxWidth: layer.bbox.w, boxHeight: layer.bbox.h, typography: typo, spans: layer.spans, wrapWidth: wrapW, fixedSize: typo.fontSize }, measureLineWidth) : null;
  const fontSize = typo.fontSize ?? layout?.fontSize ?? fitTextToBox(text, layer.bbox.w, layer.bbox.h, typo).fontSize;
  const lines = layer.layoutLines ?? layout?.lines ?? wordWrap(text, fontSize, typo, wrapW);
  let width: number;
  let height: number;
  if (layer.spans?.length) {
    const resolved = resolveSpans(text, typo, layer.spans);
    const ctx = document.createElement("canvas").getContext("2d")!;
    let offset = 0;
    const lineWidths = lines.map(line => {
      const start = offset;
      const end = start + line.length;
      let lineWidth = 0;
      for (const span of resolved) {
        const from = Math.max(start, span.start);
        const to = Math.min(end, span.end);
        if (from >= to) continue;
        const fs = span.fontSize || fontSize;
        const family = span.fontFamily || typo.fontFamily || "Arial, sans-serif";
        ctx.font = `${span.fontStyle} ${span.fontWeight >= 700 ? "bold" : "normal"} ${fs}px ${family}`;
        lineWidth += ctx.measureText(line.slice(from - start, to - start)).width;
      }
      offset = end + 1;
      return lineWidth;
    });
    width = Math.max(0, ...lineWidths);
    height = lines.length * fontSize * 1.25;
  } else {
    width = Math.max(0, ...lines.map(line => measureLineWidth(line, fontSize, typo)));
    height = lines.length * fontSize;
  }
  const newW = Math.ceil(Math.max(4, width));
  const newH = Math.ceil(Math.max(4, height));
  const oldW = layer.bbox.w, oldH = layer.bbox.h;
  if (newW === oldW && newH === oldH && layer.wrapWidth === wrapW) return false;
  const align = typo.align || "left";
  const valign = typo.verticalAlign || "middle";
  const ax = align === "center" ? oldW / 2 : align === "right" ? oldW : 0;
  const ay = valign === "top" ? 0 : valign === "bottom" ? oldH : oldH / 2;
  const bx = align === "center" ? newW / 2 : align === "right" ? newW : 0;
  const by = valign === "top" ? 0 : valign === "bottom" ? newH : newH / 2;
  const rad = ((typo.rotation || 0) * Math.PI) / 180;
  const rotate = (x: number, y: number) => ({ x: x * Math.cos(rad) - y * Math.sin(rad), y: x * Math.sin(rad) + y * Math.cos(rad) });
  const oldAnchor = rotate(ax, ay), newAnchor = rotate(bx, by);
  const wx = layer.bbox.x + oldAnchor.x, wy = layer.bbox.y + oldAnchor.y;
  layer.bbox.x = Math.round(wx - newAnchor.x);
  layer.bbox.y = Math.round(wy - newAnchor.y);
  layer.bbox.w = newW; layer.bbox.h = newH; layer.wrapWidth = wrapW;
  return true;
}
