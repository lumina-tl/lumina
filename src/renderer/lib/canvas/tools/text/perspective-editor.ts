import Konva from "konva";
import { PerspectiveSession, type Handle, type Point, type Quad } from "./perspective-session";
import { state } from "../../../state";
import { canvas } from "../../index";
import { isSpacePressed } from "../../viewport";
import { history } from "../../../history";
import * as i18n from "../../../i18n";
import { createIcons } from "../../../ui/icons";
import type { PageLayer } from "../../../../types";
import { insetQuad, orderQuad, placeQuad } from "./perspective-geometry";
import { addPerspectiveImage } from "./perspective";
import { layerTextNodes } from "./shared";
import { acquirePerspectiveFormatBar, releasePerspectiveFormatBar } from "./format-bar";

let makePreviewNode: ((layer: PageLayer) => Konva.Group) | null = null;
let refreshSidebar: (() => void) | null = null;
export function setPerspectivePreviewFactory(factory: (layer: PageLayer) => Konva.Group, refresh: () => void): void { makePreviewNode = factory; refreshSidebar = refresh; }

/** Integration supplies image/stage transforms and commits atomically through history. */
export interface PerspectiveEditorOptions {
  session: PerspectiveSession;
  host: Konva.Layer;
  toolbar: HTMLElement;
  imageToStage(point: Point): Point;
  stageToImage(point: Point): Point;
  orderQuad(points: Point[]): Quad | null;
  insetQuad(quad: Quad, margin: number): Quad;
  manualQuad(): Quad;
  isText: boolean;
  t(key: string, params?: Record<string, string | number>): string;
  preview(quad: Quad | null, dragging: boolean): void;
  finish(quad: Quad | null, cancel: boolean): void;
  /** Draw sampled canvas content into magnifier; coordinates are stage pixels. */
  magnify?(canvas: HTMLCanvasElement, point: Point): void;
}

export class PerspectiveEditor {
  private options: PerspectiveEditorOptions;
  private overlay: Konva.Group | null = null;
  private frame: number | null = null;
  private dragging = false;
  private pointerDown: Point | null = null;
  private magnifier: HTMLCanvasElement;
  private closed = false;
  constructor(options: PerspectiveEditorOptions) {
    this.options = options;
    this.magnifier = document.createElement("canvas");
    this.magnifier.width = 120; this.magnifier.height = 120;
    this.magnifier.className = "perspective-magnifier";
    Object.assign(this.magnifier.style, { position: "fixed", pointerEvents: "none", display: "none", zIndex: "10000" });
    document.body.appendChild(this.magnifier);
    options.host.getStage()?.container().addEventListener("mouseleave", this.hideMagnifierOnLeave);
    window.addEventListener("keyup", this.restoreCursor);
    window.addEventListener("mouseup", this.restoreCursor);
    document.addEventListener("keydown", this.keydown, true);
    this.render();
  }
  private get session(): PerspectiveSession { return this.options.session; }
  private schedule(): void {
    if (this.frame !== null) return;
    this.frame = requestAnimationFrame(() => { this.frame = null; this.options.preview(this.result(), this.dragging); });
  }
  private startPicking(): void {
    this.session.startPicking();
    this.options.preview(null, false);
    this.render();
  }
  private cancelPicking(): void {
    this.session.stopPicking();
    delete this.options.toolbar.dataset.error;
    this.render();
    this.options.preview(this.result(), false);
  }
  private result(): Quad | null { return this.session.quad ? (this.session.margin === 0 ? structuredClone(this.session.quad) : this.options.insetQuad(this.session.quad, this.session.margin)) : null; }
  private showMagnifier(point: Point): void {
    const stage = this.options.host.getStage();
    if (!stage || !this.options.magnify) return;
    const rect = stage.container().getBoundingClientRect();
    const x = rect.left + point.x, y = rect.top + point.y;
    const right = point.x < rect.width / 2;
    this.magnifier.style.left = `${Math.max(0, Math.min(innerWidth - 124, x + (right ? 25 : -145)))}px`;
    this.magnifier.style.top = `${Math.max(0, Math.min(innerHeight - 124, y - 60))}px`;
    this.magnifier.style.display = "block";
    this.options.magnify(this.magnifier, point);
  }
  private hideMagnifier(): void { this.magnifier.style.display = "none"; }
  private hideMagnifierOnLeave = (): void => { this.hideMagnifier(); };
  private restoreCursor = (): void => {
    requestAnimationFrame(() => {
      const container = document.getElementById("canvas-container");
      if (!this.closed && container && !isSpacePressed()) container.style.cursor = this.session.picking ? "crosshair" : "default";
    });
  };
  private keydown = (event: KeyboardEvent): void => {
    if (event.target instanceof HTMLElement && (event.target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(event.target.tagName)) && !this.options.toolbar.contains(event.target)) return;
    if (event.key === "Escape") {
    event.preventDefault(); event.stopImmediatePropagation();
    if (this.session.picking) this.cancelPicking();
    else this.close(true);
    }
    else if (event.key === "Enter") { event.preventDefault(); event.stopImmediatePropagation(); this.close(false); }
    else {
      if (event.target instanceof HTMLInputElement && this.options.toolbar.contains(event.target)) return;
      const vectors: Record<string, [number, number]> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
      const vector = vectors[event.key];
      if (vector && this.session.quad && !event.ctrlKey && !event.metaKey && !event.altKey) { event.preventDefault(); event.stopImmediatePropagation(); const n = event.shiftKey ? 10 : 1; this.session.nudge(vector[0] * n, vector[1] * n); this.render(); this.schedule(); }
    }
  };
  /** Call after each canvas render, passing its new topmost overlay layer. */
  render(host = this.options.host): void {
    if (this.closed) return;
    if (this.session.quad) this.hideMagnifier();
    this.overlay?.destroy(); this.options.host = host;
    const group = new Konva.Group({ name: "perspective-overlay" }); this.overlay = group; host.add(group);
    const points = this.session.picking ? this.session.picks : this.session.quad || [];
    const stagePoints = points.map(p => this.options.imageToStage(p));
    if (this.session.picking) group.add(new Konva.Rect({ name: "perspective-pick-surface", width: host.getStage()?.width() ?? 0, height: host.getStage()?.height() ?? 0, fill: "rgba(0,0,0,0.001)" }));
    if (stagePoints.length > 1) group.add(new Konva.Line({ points: stagePoints.flatMap(p => [p.x, p.y]), closed: !!this.session.quad, stroke: "#e94560", strokeWidth: 2, dash: [5, 4], listening: false, name: "perspective-outline" }));
    if (!this.session.quad) {
      stagePoints.forEach((point) => group.add(new Konva.Circle({ ...point, radius: 4, fill: "#e94560", listening: false, name: "perspective-pick-point" })));
    }
    if (this.session.quad && !this.session.picking) {
      const area = new Konva.Line({ points: stagePoints.flatMap(p => [p.x, p.y]), closed: true, fill: "rgba(233,69,96,0.01)", draggable: true, name: "perspective-interior" });
      group.add(area); this.bindDrag(area, { kind: "interior" });
      stagePoints.forEach((p, i) => {
        const next = stagePoints[(i + 1) % 4];
        const edge = new Konva.Circle({ x: (p.x + next.x) / 2, y: (p.y + next.y) / 2, radius: 5, stroke: "#e94560", strokeWidth: 1, hitStrokeWidth: 18, fill: "#e94560", draggable: true, name: "perspective-edge" });
        group.add(edge); this.bindDrag(edge, { kind: "edge", index: i });
        const corner = new Konva.Circle({ x: p.x, y: p.y, radius: 6, hitStrokeWidth: 18, fill: "white", stroke: "#e94560", strokeWidth: 2, draggable: true, name: "perspective-corner" });
        group.add(corner); this.bindDrag(corner, { kind: "corner", index: i });
      });
    }
    group.on("mousedown touchstart", () => {
      const point = host.getStage()?.getPointerPosition();
      this.pointerDown = point ? { ...point } : null;
    });
    group.on("click tap", (event) => {
      if ((event.evt instanceof MouseEvent && event.evt.button !== 0) || isSpacePressed()) return;
      event.cancelBubble = true;
      const point = host.getStage()?.getPointerPosition();
      if (point && this.pointerDown && Math.hypot(point.x - this.pointerDown.x, point.y - this.pointerDown.y) <= 3 && (this.session.picking ? event.target.name() === "perspective-pick-surface" : event.target.name() === "perspective-interior")) this.click(point);
      this.pointerDown = null;
    });
    group.on("mousemove touchmove", () => {
      const point = host.getStage()?.getPointerPosition();
      if (point) this.pointerMove(point);
    });
    const container = document.getElementById("canvas-container");
    if (container && !isSpacePressed()) container.style.cursor = this.session.picking ? "crosshair" : "default";
    if (this.session.quad) delete this.options.toolbar.dataset.error;
    this.renderToolbar(); history._updateButtons(); host.batchDraw();
    this.positionToolbar();
  }
  private bindDrag(node: Konva.Node, handle: Handle): void {
    let start: Point = { x: 0, y: 0 };
    node.on("dragstart", () => {
      if (isSpacePressed()) { node.stopDrag(); return; }
      const p = this.pointerDown || this.options.host.getStage()?.getPointerPosition();
      if (!p) return;
      start = this.options.stageToImage(p); this.session.beginMove(handle); this.dragging = true;
    });
    node.on("dragmove", event => {
      const p = this.options.host.getStage()?.getPointerPosition(); if (!p) return;
      const at = this.options.stageToImage(p), e = event.evt as MouseEvent;
      if (this.session.move(at.x - start.x, at.y - start.y, e.shiftKey, e.altKey)) this.schedule();
      this.updateOverlayDuringDrag();
      if (handle.kind === "corner") this.showMagnifier(p);
    });
    node.on("dragend", () => { if (!this.dragging) return; this.session.endMove(); this.dragging = false; this.hideMagnifier(); this.render(); this.schedule(); });
  }
  private updateOverlayDuringDrag(): void {
    if (!this.overlay || !this.session.quad) return;
    const points = this.session.quad.map(p => this.options.imageToStage(p));
    this.overlay.find<Konva.Line>(".perspective-outline").forEach(line => line.points(points.flatMap(p => [p.x, p.y])));
    this.overlay.find<Konva.Line>(".perspective-interior").forEach(line => { line.position({ x: 0, y: 0 }); line.points(points.flatMap(p => [p.x, p.y])); });
    this.overlay.find<Konva.Circle>(".perspective-corner").forEach((node, i) => node.position(points[i]));
    this.overlay.find<Konva.Circle>(".perspective-edge").forEach((node, i) => node.position({ x: (points[i].x + points[(i + 1) % 4].x) / 2, y: (points[i].y + points[(i + 1) % 4].y) / 2 }));
    this.options.host.batchDraw();
  }
  /** Integrator forwards unmodified primary clicks; wheel, pan and Space remain untouched. */
  click(point: Point): void {
    if (this.closed) return;
    if (!this.session.picking) return;
    if (!this.session.pick(this.options.stageToImage(point), this.options.orderQuad, this.options.isText)) {
      this.options.toolbar.dataset.error = this.options.t("perspective.invalidQuad");
    } else delete this.options.toolbar.dataset.error;
    this.render();
    if (this.session.quad && !this.session.picking) this.schedule();
    else this.options.preview(this.result(), false);
  }
  pointerMove(point: Point): void { if (this.session.picking && !isSpacePressed()) this.showMagnifier(point); }
  refreshPreview(): void {
    const quad = this.result();
    if (quad) this.options.preview(quad, this.dragging);
  }
  undo(): boolean { const changed = this.session.undo(); if (changed) { delete this.options.toolbar.dataset.error; this.render(); this.schedule(); } return changed; }
  private positionToolbar(): void {
    const stage = this.options.host.getStage();
    const container = document.getElementById("canvas-container");
    if (!stage || !container) return;
    const points = (this.session.picking ? this.session.picks : this.session.quad || []).map(point => this.options.imageToStage(point));
    const rect = stage.container().getBoundingClientRect();
    const centerX = points.length ? points.reduce((sum, point) => sum + point.x, 0) / points.length : stage.width() / 2;
    const ys = points.map(point => point.y);
    const scaleX = rect.width / Math.max(1, stage.width());
    const scaleY = rect.height / Math.max(1, stage.height());
    const topEdge = ys.length ? Math.min(...ys) : 0;
    const bottomEdge = ys.length ? Math.max(...ys) : 0;
    const containerRect = container.getBoundingClientRect();
    const localCenterX = rect.left - containerRect.left + centerX * scaleX;
    const localTop = rect.top - containerRect.top;
    const bar = this.options.toolbar;
    const barWidth = bar.offsetWidth;
    const left = Math.max(8, Math.min(container.clientWidth - barWidth - 8, localCenterX - barWidth / 2));
    let top = this.session.quad ? localTop + bottomEdge * scaleY + 18 : 8;
    if (top + bar.offsetHeight > container.clientHeight - 4) top = Math.max(4, localTop + topEdge * scaleY - bar.offsetHeight - 12);
    bar.style.left = `${left}px`;
    bar.style.top = `${Math.max(4, Math.min(container.clientHeight - bar.offsetHeight - 4, top))}px`;
  }
  private renderToolbar(): void {
    const bar = this.options.toolbar; bar.replaceChildren();
    const button = (key: string, action: () => void, icon: string, title = this.options.t(key)) => {
      const el = document.createElement("button"); el.type = "button"; el.className = "text-format-btn"; el.title = title; el.setAttribute("aria-label", title);
      el.innerHTML = `<i data-lucide="${icon}" class="w-3.5 h-3.5 shrink-0"></i>`;
      el.addEventListener("mousedown", event => event.preventDefault()); el.addEventListener("click", action); bar.appendChild(el);
    };
    const divider = () => { const el = document.createElement("div"); el.className = "text-format-divider"; bar.appendChild(el); };
    if (this.session.picking) {
      const hint = document.createElement("span"); hint.className = "perspective-hint"; hint.textContent = bar.dataset.error || this.options.t("perspective.pickHint", { count: this.session.picks.length }); bar.appendChild(hint);
      button("perspective.cancel", () => this.cancelPicking(), "x", this.options.t("perspective.cancel"));
    } else {
      button("perspective.pickAgain", () => this.startPicking(), "vector-square", this.options.t("perspective.pickAgain"));
      const pickLabel = bar.lastElementChild as HTMLButtonElement;
      pickLabel.append(` ${this.options.t("perspective.pickAgain")}`);
      pickLabel.setAttribute("aria-label", this.options.t("perspective.pickAgain"));
      button("perspective.undo", () => { this.undo(); }, "undo");
      button("perspective.reset", () => { this.session.reset(this.options.manualQuad()); this.render(); this.schedule(); }, "rotate-ccw");
      divider();
      const label = document.createElement("label"); label.textContent = this.options.t("perspective.margin");
      const margin = document.createElement("input"); margin.type = "range"; margin.min = "0"; margin.max = "25"; margin.value = String(this.session.margin * 100); margin.setAttribute("aria-label", this.options.t("perspective.margin"));
      const value = document.createElement("span"); value.textContent = `${margin.value}%`;
      margin.addEventListener("input", () => { this.session.setMargin(Number(margin.value) / 100); value.textContent = `${margin.value}%`; history._updateButtons(); this.schedule(); });
      label.appendChild(margin); label.appendChild(value); bar.appendChild(label);
      divider();
      button("perspective.done", () => this.close(false), "check", this.options.t("perspective.done"));
      button("perspective.cancel", () => this.close(true), "x", this.options.t("perspective.cancel"));
    }
    createIcons({ root: bar });
  }
  /** Caller applies final quad and creates one history entry only if state changed. */
  close(cancel: boolean): void {
    if (this.closed) return;
    this.closed = true;
    if (this.frame !== null) cancelAnimationFrame(this.frame);
    this.overlay?.destroy(); this.options.host.batchDraw(); this.magnifier.remove(); this.options.toolbar.replaceChildren();
    document.removeEventListener("keydown", this.keydown, true);
    window.removeEventListener("keyup", this.restoreCursor);
    window.removeEventListener("mouseup", this.restoreCursor);
    this.options.host.getStage()?.container().removeEventListener("mouseleave", this.hideMagnifierOnLeave);
    this.options.finish(cancel ? null : this.result(), cancel);
  }
}

let activeEditor: PerspectiveEditor | null = null;
let activeSession: PerspectiveSession | null = null;
let sessionLayer: PageLayer | null = null;
let baseline: { bbox: PageLayer["bbox"]; typography: PageLayer["typography"]; perspective: PageLayer["perspective"]; pathNodes: PageLayer["pathNodes"]; wrapWidth: PageLayer["wrapWidth"]; layoutLines: PageLayer["layoutLines"] } | null = null;

function layerQuad(layer: PageLayer): Quad {
  const points = layer.perspective || [[0, 0], [1, 0], [1, 1], [0, 1]];
  const angle = (layer.typography.rotation || 0) * Math.PI / 180;
  const cos = Math.cos(angle), sin = Math.sin(angle);
  return points.map(([x, y]) => ({ x: layer.bbox.x + x * layer.bbox.w * cos - y * layer.bbox.h * sin, y: layer.bbox.y + x * layer.bbox.w * sin + y * layer.bbox.h * cos })) as Quad;
}

export function beginPerspectiveEdit(layer: PageLayer): void {
  if (activeEditor) finishPerspectiveEdit();
  const host = canvas.getLayer(), stage = canvas.getStage(), container = document.getElementById("canvas-container");
  if (!host || !stage || !container || layer.locked || !layer.visible || !state.getActivePage()?.layers.includes(layer) || !["text-free", "text-dialogue", "image", "shape"].includes(layer.type)) return;
  baseline = structuredClone({ bbox: layer.bbox, typography: layer.typography, perspective: layer.perspective, pathNodes: layer.pathNodes, wrapWidth: layer.wrapWidth, layoutLines: layer.layoutLines });
  const originalQuad = layerQuad(layer);
  const manualQuad = layerQuad({ ...layer, perspective: undefined });
  const manual = (): Quad => structuredClone(manualQuad);
  sessionLayer = layer;
  activeSession = new PerspectiveSession(layer.id, originalQuad);
  state.editingPerspectiveLayerId = layer.id;
  const toolbar = acquirePerspectiveFormatBar();
  toolbar.classList.add("perspective-session-bar");
  const imageToStage = (point: Point): Point => { const off = canvas.getOffset(), sr = canvas.getScaleRatio(); return { x: off.x + point.x * sr, y: off.y + point.y * sr }; };
  const stageToImage = (point: Point): Point => { const off = canvas.getOffset(), sr = canvas.getScaleRatio(); return { x: (point.x - off.x) / sr, y: (point.y - off.y) / sr }; };
  activeEditor = new PerspectiveEditor({
    session: activeSession, host, toolbar, imageToStage, stageToImage, orderQuad, insetQuad, manualQuad: manual,
    isText: layer.type === "text-free" || layer.type === "text-dialogue", t: i18n.t,
    preview: (quad, dragging) => {
      if (!baseline || !sessionLayer) return;
      if (!quad) { canvas.render(); return; }
      const source = { ...layer, bbox: { ...baseline.bbox }, typography: { ...baseline.typography }, perspective: baseline.perspective, pathNodes: baseline.pathNodes ? structuredClone(baseline.pathNodes) : undefined, wrapWidth: baseline.wrapWidth, layoutLines: baseline.layoutLines ? structuredClone(baseline.layoutLines) : undefined };
      if (quad && !(baseline.perspective && activeSession?.baseline && JSON.stringify(quad) === JSON.stringify(activeSession.baseline))) placeQuad(source, quad);
      const index = layerTextNodes.findIndex((item) => item.getAttr("layerId") === layer.id);
      const old = layerTextNodes[index];
      if (!old) return;
      if (!makePreviewNode) return;
      const node = makePreviewNode(source);
      addPerspectiveImage(source, node, canvas.getScaleRatio(), dragging ? 1 : Math.max(2, canvas.getScaleRatio()));
      const z = old.zIndex(); old.destroy(); host.add(node); node.zIndex(z); node.listening(false);
      layerTextNodes[index] = node; host.batchDraw();
    },
    magnify: (magnifier, point) => {
      const overlay = host.findOne<Konva.Group>(".perspective-overlay");
      overlay?.hide();
      const source = stage.toCanvas({ x: point.x - 30, y: point.y - 30, width: 60, height: 60, pixelRatio: 1 });
      overlay?.show();
      const ctx = magnifier.getContext("2d");
      if (!ctx) return;
      ctx.clearRect(0, 0, 120, 120);
      ctx.drawImage(source, 0, 0, 60, 60, 0, 0, 120, 120);
      ctx.strokeStyle = "#e94560"; ctx.beginPath(); ctx.moveTo(60, 50); ctx.lineTo(60, 70); ctx.moveTo(50, 60); ctx.lineTo(70, 60); ctx.stroke();
    },
    finish: (quad, cancel) => {
      const stillExists = state.getActivePage()?.layers.includes(layer);
      const original = baseline;
      if (!cancel && quad && stillExists) {
        const unchanged = original?.perspective && activeSession?.baseline && JSON.stringify(quad) === JSON.stringify(activeSession.baseline);
        if (!unchanged) placeQuad(layer, quad);
      }
      const changed = !cancel && stillExists && original && JSON.stringify({ bbox: layer.bbox, typography: layer.typography, perspective: layer.perspective, pathNodes: layer.pathNodes, wrapWidth: layer.wrapWidth, layoutLines: layer.layoutLines }) !== JSON.stringify(original);
      activeEditor = null; activeSession = null; sessionLayer = null; baseline = null;
      state.editingPerspectiveLayerId = null;
      toolbar.classList.remove("perspective-session-bar"); releasePerspectiveFormatBar(); container.style.cursor = "";
      canvas.render();
      if (changed) { history.snapshot(); refreshSidebar?.(); }
      history._updateButtons();
    },
  });
  canvas.render();
}

export function finishPerspectiveEdit(cancel = false): void { activeEditor?.close(cancel); }
export function undoPerspectiveEdit(): boolean { if (!activeEditor) return false; activeEditor.undo(); return true; }
export function perspectiveCanUndo(): boolean { return !!activeSession?.canUndo(); }
export function perspectiveEditing(): boolean { return activeEditor !== null; }
export function renderPerspectiveEditor(host: Konva.Layer): void {
  if (!activeEditor || !sessionLayer || !state.getActivePage()?.layers.includes(sessionLayer)) return;
  activeEditor.render(host);
  activeEditor?.refreshPreview();
}
