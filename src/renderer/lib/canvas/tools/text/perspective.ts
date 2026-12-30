import Konva from "konva";
import { canvas } from "../../index";
import type { PageLayer } from "../../../../types";
import { log } from "../../../logger";
import { imageCompositeOperation } from "../../image-adjustments";

import { inverseHomography, limitedPerspectiveScale } from "./perspective-math";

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
  gl.shaderSource(fragment, "precision highp float; varying vec2 v; uniform sampler2D t; uniform mat3 h; void main(){vec2 pos=vec2(v.x,1.-v.y); vec3 q=h*vec3(pos,1.); vec2 uv=q.xy/q.z; if(q.z<=0.||any(lessThan(uv,vec2(0.)))||any(greaterThan(uv,vec2(1.)))){gl_FragColor=vec4(0.);return;} gl_FragColor=texture2D(t,uv);}");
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
  const g = renderer();
  if (!g || !program || !texture || !buffer) return null;
  const maxTextureSize = g.getParameter(g.MAX_TEXTURE_SIZE) as number;
  const outputScale = limitedPerspectiveScale(maxX - minX, maxY - minY, scale, maxTextureSize);
  if (!outputScale) return null;
  const sideLimit = Math.min(4096, maxTextureSize);
  const width = Math.min(sideLimit, Math.max(1, Math.ceil((maxX - minX) * outputScale)));
  const height = Math.min(sideLimit, Math.max(1, Math.ceil((maxY - minY) * outputScale)));
  const sourceScale = limitedPerspectiveScale(source.width, source.height, 1, maxTextureSize);
  if (!sourceScale) return null;
  let upload = source;
  if (sourceScale < 1) {
    upload = document.createElement("canvas");
    upload.width = Math.max(1, Math.floor(source.width * sourceScale));
    upload.height = Math.max(1, Math.floor(source.height * sourceScale));
    upload.getContext("2d")!.drawImage(source, 0, 0, upload.width, upload.height);
  }
  const output = document.createElement("canvas"); output.width = width; output.height = height;
  g.canvas.width = width; g.canvas.height = height;
  g.viewport(0, 0, width, height); g.useProgram(program);
  g.bindBuffer(g.ARRAY_BUFFER, buffer); g.bufferData(g.ARRAY_BUFFER, new Float32Array([-1,-1,1,-1,-1,1,1,1]), g.STATIC_DRAW);
  const p = g.getAttribLocation(program, "p"); g.enableVertexAttribArray(p); g.vertexAttribPointer(p, 2, g.FLOAT, false, 0, 0);
  g.bindTexture(g.TEXTURE_2D, texture); g.texParameteri(g.TEXTURE_2D, g.TEXTURE_MIN_FILTER, g.LINEAR); g.texParameteri(g.TEXTURE_2D, g.TEXTURE_MAG_FILTER, g.LINEAR); g.texParameteri(g.TEXTURE_2D, g.TEXTURE_WRAP_S, g.CLAMP_TO_EDGE); g.texParameteri(g.TEXTURE_2D, g.TEXTURE_WRAP_T, g.CLAMP_TO_EDGE); g.pixelStorei(g.UNPACK_PREMULTIPLY_ALPHA_WEBGL, 1); g.texImage2D(g.TEXTURE_2D, 0, g.RGBA, g.RGBA, g.UNSIGNED_BYTE, upload);
  const dest = corners.map(p => ({ x: (p.x - minX) / (maxX - minX), y: (p.y - minY) / (maxY - minY) }));
  const h = inverseHomography(dest);
  g.uniformMatrix3fv(g.getUniformLocation(program, "h"), false, new Float32Array([h[0],h[3],h[6],h[1],h[4],h[7],h[2],h[5],h[8]]));
  g.drawArrays(g.TRIANGLE_STRIP, 0, 4);
  if (g.getError() !== g.NO_ERROR) {
    log.error("fe", `Perspective WebGL draw failed (${width}x${height}): ${JSON.stringify(corners)}`);
    return null;
  }
  output.getContext("2d")!.drawImage(g.canvas as HTMLCanvasElement, 0, 0);
  return { canvas: output, x: minX, y: minY, bounds: corners };
}

export function addPerspectiveImage(layer: PageLayer, group: Konva.Group, scale = canvas.getScaleRatio(), quality = Math.max(2, scale)): void {
  if (!layer.perspective) return;
  const sr = scale;
  const g = renderer();
  if (!g) return;
  const sourceWidth = Math.max(1, layer.bbox.w * sr);
  const sourceHeight = Math.max(1, layer.bbox.h * sr);
  const pixelRatio = limitedPerspectiveScale(sourceWidth, sourceHeight, quality, g.getParameter(g.MAX_TEXTURE_SIZE) as number);
  if (!pixelRatio) return;
  const sourceNode = group.clone({ x: 0, y: 0, rotation: 0, scaleX: 1, scaleY: 1 });
  let source: HTMLCanvasElement;
  try {
    source = sourceNode.toCanvas({
      x: 0,
      y: 0,
      width: sourceWidth,
      height: sourceHeight,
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
