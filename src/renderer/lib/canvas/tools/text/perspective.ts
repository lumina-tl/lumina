import Konva from "konva";
import { state } from "../../../state";
import { canvas } from "../../index";
import { history } from "../../../history";
import type { PageLayer } from "../../../../types";
import { log } from "../../../logger";
import { imageCompositeOperation } from "../../image-adjustments";

import { inverseHomography, isConvexPerspective } from "./perspective-math";

let editBaseline: { layerId: string; perspective: PageLayer["perspective"] } | null = null;

export function beginPerspectiveEdit(layer: PageLayer): void {
  editBaseline = { layerId: layer.id, perspective: layer.perspective ? structuredClone(layer.perspective) : undefined };
  state.editingPerspectiveLayerId = layer.id;
}

export function finishPerspectiveEdit(cancel = false): void {
  const layerId = state.editingPerspectiveLayerId;
  const layer = state.getActivePage()?.layers.find((item) => item.id === layerId);
  if (cancel && layer && editBaseline?.layerId === layer.id) {
    if (editBaseline.perspective) layer.perspective = structuredClone(editBaseline.perspective);
    else delete layer.perspective;
    history.replace();
  } else if (!cancel && layer && editBaseline?.layerId === layer.id && JSON.stringify(editBaseline.perspective) !== JSON.stringify(layer.perspective)) {
    history.snapshot();
  }
  editBaseline = null;
  state.editingPerspectiveLayerId = null;
  canvas.render();
}

if (typeof document !== "undefined") {
  document.addEventListener("keydown", (event) => {
    if (!state.editingPerspectiveLayerId || (event.target instanceof HTMLElement && (event.target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(event.target.tagName)))) return;
    if (event.key === "Enter") {
      event.preventDefault();
      finishPerspectiveEdit();
    } else if (event.key === "Escape") {
      event.preventDefault();
      finishPerspectiveEdit(true);
    }
  });
}

export function perspectiveCorners(layer: PageLayer): Array<{ x: number; y: number }> {
  const points = layer.perspective || [[0, 0], [1, 0], [1, 1], [0, 1]];
  return points.map(([x, y]) => ({ x: x * layer.bbox.w, y: y * layer.bbox.h }));
}

let gl: WebGLRenderingContext | null = null;
let program: WebGLProgram | null = null;
let texture: WebGLTexture | null = null;
let buffer: WebGLBuffer | null = null;
function renderer(): WebGLRenderingContext | null {
  if (gl) return gl;
  const canvas = document.createElement("canvas");
  gl = canvas.getContext("webgl", { alpha: true, premultipliedAlpha: true, preserveDrawingBuffer: true });
  if (!gl) return null;
  gl.canvas.addEventListener("webglcontextlost", (event) => {
    event.preventDefault();
    program = null;
    texture = null;
    buffer = null;
    gl = null;
    log.warn("fe", "Perspective WebGL context lost; falling back to normal layer rendering");
  });
  const vertex = gl.createShader(gl.VERTEX_SHADER)!;
  gl.shaderSource(vertex, "attribute vec2 p; varying vec2 v; void main(){v=p*0.5+0.5; gl_Position=vec4(p,0.,1.);}");
  gl.compileShader(vertex);
  if (!gl.getShaderParameter(vertex, gl.COMPILE_STATUS)) {
    log.error("fe", `Perspective vertex shader failed: ${gl.getShaderInfoLog(vertex)}`);
    gl = null;
    return null;
  }
  const fragment = gl.createShader(gl.FRAGMENT_SHADER)!;
  gl.shaderSource(fragment, "precision highp float; varying vec2 v; uniform sampler2D t; uniform mat3 h; void main(){vec2 pos=vec2(v.x,1.-v.y); vec3 q=h*vec3(pos,1.); vec2 uv=q.xy/q.z; if(q.z<=0.||any(lessThan(uv,vec2(0.)))||any(greaterThan(uv,vec2(1.)))){gl_FragColor=vec4(0.);return;} gl_FragColor=texture2D(t,vec2(uv.x,1.-uv.y));}");
  gl.compileShader(fragment);
  if (!gl.getShaderParameter(fragment, gl.COMPILE_STATUS)) {
    log.error("fe", `Perspective fragment shader failed: ${gl.getShaderInfoLog(fragment)}`);
    gl = null;
    return null;
  }
  program = gl.createProgram()!;
  gl.attachShader(program, vertex); gl.attachShader(program, fragment); gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) { gl = null; return null; }
  texture = gl.createTexture(); buffer = gl.createBuffer();
  return gl;
}

export function warpPerspective(source: HTMLCanvasElement, layer: PageLayer, scale: number): { canvas: HTMLCanvasElement; x: number; y: number; bounds: Array<{ x: number; y: number }> } | null {
  const corners = perspectiveCorners(layer);
  const minX = Math.min(...corners.map(p => p.x)), maxX = Math.max(...corners.map(p => p.x));
  const minY = Math.min(...corners.map(p => p.y)), maxY = Math.max(...corners.map(p => p.y));
  const width = Math.ceil((maxX - minX) * scale), height = Math.ceil((maxY - minY) * scale);
  if (!width || !height) return null;
  if (width > 4096 || height > 4096 || width * height > 16_777_216) {
    log.warn("fe", `Perspective output exceeds safe GPU bounds (${width}x${height}); showing unwarped layer`);
    return null;
  }
  const g = renderer();
  if (!g || !program || !texture || !buffer) return null;
  const output = document.createElement("canvas"); output.width = width; output.height = height;
  g.canvas.width = width; g.canvas.height = height;
  g.viewport(0, 0, width, height); g.useProgram(program);
  g.bindBuffer(g.ARRAY_BUFFER, buffer); g.bufferData(g.ARRAY_BUFFER, new Float32Array([-1,-1,1,-1,-1,1,1,1]), g.STATIC_DRAW);
  const p = g.getAttribLocation(program, "p"); g.enableVertexAttribArray(p); g.vertexAttribPointer(p, 2, g.FLOAT, false, 0, 0);
  g.bindTexture(g.TEXTURE_2D, texture); g.texParameteri(g.TEXTURE_2D, g.TEXTURE_MIN_FILTER, g.LINEAR); g.texParameteri(g.TEXTURE_2D, g.TEXTURE_MAG_FILTER, g.LINEAR); g.texParameteri(g.TEXTURE_2D, g.TEXTURE_WRAP_S, g.CLAMP_TO_EDGE); g.texParameteri(g.TEXTURE_2D, g.TEXTURE_WRAP_T, g.CLAMP_TO_EDGE); g.pixelStorei(g.UNPACK_PREMULTIPLY_ALPHA_WEBGL, 1); g.texImage2D(g.TEXTURE_2D, 0, g.RGBA, g.RGBA, g.UNSIGNED_BYTE, source);
  const dest = corners.map(p => ({ x: (p.x - minX) / (maxX - minX), y: (p.y - minY) / (maxY - minY) }));
  const h = inverseHomography(dest);
  g.uniformMatrix3fv(g.getUniformLocation(program, "h"), false, new Float32Array([h[0],h[3],h[6],h[1],h[4],h[7],h[2],h[5],h[8]]));
  g.drawArrays(g.TRIANGLE_STRIP, 0, 4);
  if (g.getError() !== g.NO_ERROR) {
    log.error("fe", `Perspective WebGL draw failed (${width}x${height}): ${JSON.stringify(corners)}`);
    return null;
  }
  const pixels = new Uint8Array(width * height * 4); g.readPixels(0, 0, width, height, g.RGBA, g.UNSIGNED_BYTE, pixels);
  const ctx = output.getContext("2d")!;
  const image = ctx.createImageData(width, height);
  image.data.set(pixels);
  ctx.putImageData(image, 0, 0);
  let alphaPixels = 0;
  for (let i = 3; i < pixels.length; i += 4) if (pixels[i]) alphaPixels++;
  if (!alphaPixels) {
    log.warn("fe", `Perspective warp produced an empty image (${width}x${height})`);
    return null;
  }
  return { canvas: output, x: minX, y: minY, bounds: corners };
}

export function addPerspectiveImage(layer: PageLayer, group: Konva.Group, scale = canvas.getScaleRatio()): void {
  if (!layer.perspective) return;
  const sr = scale;
  const pixelRatio = Math.max(2, sr);
  const sourceNode = group.clone({ x: 0, y: 0, rotation: 0, scaleX: 1, scaleY: 1 });
  let source: HTMLCanvasElement;
  try {
    source = sourceNode.toCanvas({
      x: 0,
      y: 0,
      width: Math.max(1, layer.bbox.w * sr),
      height: Math.max(1, layer.bbox.h * sr),
      pixelRatio,
    });
  } catch (error) {
    log.error("fe", `Perspective source snapshot failed for ${layer.id}: ${error}`);
    sourceNode.destroy();
    return;
  }
  sourceNode.destroy();
  let warped: ReturnType<typeof warpPerspective>;
  try {
    warped = warpPerspective(source, layer, sr * pixelRatio);
  } catch (error) {
    log.error("fe", `Perspective warp failed for ${layer.id}: ${error}`);
    return;
  }
  if (!warped) {
    log.warn("fe", `Perspective warp unavailable; showing unwarped layer ${layer.id}`);
    return;
  }
  group.getChildren().forEach((child) => child.visible(false));
  const minX = Math.min(...warped.bounds.map((p) => p.x));
  const maxX = Math.max(...warped.bounds.map((p) => p.x));
  const minY = Math.min(...warped.bounds.map((p) => p.y));
  const maxY = Math.max(...warped.bounds.map((p) => p.y));
  const image = new Konva.Image({
    image: warped.canvas,
    globalCompositeOperation: layer.type === "image" ? imageCompositeOperation(layer.blendMode) : "source-over",
    x: minX * sr,
    y: minY * sr,
    width: (maxX - minX) * sr,
    height: (maxY - minY) * sr,
    hitFunc: (ctx, shape) => {
      const pts = warped.bounds.map((p) => ({ x: (p.x - minX) * sr, y: (p.y - minY) * sr }));
      ctx.beginPath();
      ctx.moveTo(pts[0].x, pts[0].y);
      for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
      ctx.closePath();
      ctx.fillStrokeShape(shape);
    },
    name: "layer-perspective-image",
  });
  group.add(image);
}

function refreshPerspectiveImage(layer: PageLayer, group: Konva.Group): void {
  group.findOne<Konva.Image>(".layer-perspective-image")?.destroy();
  group.getChildren().forEach((child) => child.visible(true));
  addPerspectiveImage(layer, group);
}

export function addPerspectiveHandles(layer: PageLayer, host: Konva.Layer, group: Konva.Group): void {
  if (state.editingPerspectiveLayerId !== layer.id || !layer.perspective) return;
  const sr = canvas.getScaleRatio();
  const toGroup = (p: [number, number]) => ({ x: p[0] * layer.bbox.w * sr, y: p[1] * layer.bbox.h * sr });
  const toStage = (point: [number, number]) => group.getAbsoluteTransform().point(toGroup(point));
  const coords = layer.perspective.map(toStage);
  const outline = new Konva.Line({ points: coords.flatMap((p) => [p.x, p.y]), closed: true, stroke: "#e94560", strokeWidth: 1.5, dash: [5, 4], listening: false });
  host.add(outline);
  let dragStart: string | null = null;
  layer.perspective.forEach((point, i) => {
    let validPos = toStage(point);
    const handle = new Konva.Circle({ x: validPos.x, y: validPos.y, radius: 6, fill: "#fff", stroke: "#e94560", strokeWidth: 2, draggable: true, name: "perspective-handle" });
    handle.on("dragstart", () => {
      dragStart = JSON.stringify(layer.perspective);
    });
    handle.on("dragmove", () => {
      const local = group.getAbsoluteTransform().copy().invert().point({ x: handle.x(), y: handle.y() });
      const next = [...layer.perspective!] as NonNullable<PageLayer["perspective"]>;
      next[i] = [local.x / (layer.bbox.w * sr), local.y / (layer.bbox.h * sr)];
      if (!isConvexPerspective(next)) {
        handle.position(validPos);
        return;
      }
      validPos = { x: handle.x(), y: handle.y() };
      layer.perspective = next;
      outline.points(next.flatMap((p) => { const s = toStage(p); return [s.x, s.y]; }));
      refreshPerspectiveImage(layer, group);
      host.batchDraw();
    });
    handle.on("dragend", () => {
      if (dragStart !== null && dragStart !== JSON.stringify(layer.perspective)) history.snapshot();
      dragStart = null;
      canvas.render();
    });
    host.add(handle);
  });
}