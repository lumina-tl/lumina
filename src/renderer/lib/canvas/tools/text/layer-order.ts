import type { PageLayer } from "../../../../types";

type Box = PageLayer["bbox"];

function comparePosition(a: Box, b: Box): number {
  return (a.y + a.h / 2) - (b.y + b.h / 2) ||
    (a.x + a.w / 2) - (b.x + b.w / 2);
}

function overlaps(a: Box, b: Box): boolean {
  return a.x < b.x + b.w && a.x + a.w > b.x &&
    a.y < b.y + b.h && a.y + a.h > b.y;
}

export function textInsertionIndex(layers: PageLayer[], bbox: Box): number {
  let nextIndex = -1;
  let previousIndex = -1;
  let overlapIndex = layers.length;
  let fillIndex = layers.length;
  layers.forEach((layer, index) => {
    if (layer.type === "image" && layer.id.startsWith("generative-fill-")) {
      fillIndex = Math.min(fillIndex, index);
      return;
    }
    if (overlaps(bbox, layer.bbox)) overlapIndex = Math.min(overlapIndex, index);
    const comparison = comparePosition(layer.bbox, bbox);
    if (comparison > 0 && (nextIndex < 0 || comparePosition(layer.bbox, layers[nextIndex].bbox) < 0)) {
      nextIndex = index;
    } else if (comparison <= 0 && (previousIndex < 0 || comparePosition(layer.bbox, layers[previousIndex].bbox) > 0)) {
      previousIndex = index;
    }
  });
  const spatialIndex = nextIndex >= 0 ? nextIndex : previousIndex >= 0 ? previousIndex + 1 : 0;
  return Math.min(spatialIndex, overlapIndex, fillIndex);
}
