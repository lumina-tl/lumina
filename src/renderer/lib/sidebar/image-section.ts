import { createDropdown } from "../ui/dropdown";
import { state } from "../state";
import { canvas } from "../canvas/index";
import { history } from "../history";
import { createIcons } from "../ui/icons";
import { defaultTypography, type CurvePoint, type ImageAdjustments, type Page, type PageLayer } from "../../types";
import { defaultImageAdjustments, imageFlips } from "../canvas/image-adjustments";
import { bipolarFill } from "./image-slider";
import { renderLayerThumbnails } from "./layer-list";

const pendingPreviews = new Set<PageLayer>();

function refreshImagePreview(layer: PageLayer): void {
  const page = state.getActivePage();
  const host = document.getElementById("sidebar-scroll");
  if (host && page?.layers.includes(layer)) renderLayerThumbnails(host, page, layer.id);
}

function scheduleImagePreview(layer: PageLayer): void {
  if (pendingPreviews.has(layer)) return;
  pendingPreviews.add(layer);
  requestAnimationFrame(() => {
    pendingPreviews.delete(layer);
    refreshImagePreview(layer);
  });
}

let lockRatio = true;
let activeAdjustments: { page: Page | null; layer: PageLayer; close: () => void; sync: () => void; rebind: (layer: PageLayer) => void } | null = null;

function updateBipolarFill(input: HTMLInputElement): void {
  const fill = bipolarFill(Number(input.value), Number(input.min), Number(input.max));
  input.style.setProperty("--fill-start", fill.start);
  input.style.setProperty("--fill-end", fill.end);
}

function selectedImage(): PageLayer | undefined {
  const page = state.getActivePage();
  return page?.layers.find((layer) => layer.id === page._selectedLayerId && layer.type === "image");
}

export function buildImageSection(host: HTMLElement): void {
  const selected = selectedImage();
  if (activeAdjustments) {
    if (!selected || activeAdjustments.page !== state.getActivePage() || activeAdjustments.layer.id !== selected.id || selected.locked || selected.imageMissing) activeAdjustments.close();
    else if (activeAdjustments.layer !== selected) activeAdjustments.rebind(selected);
  }
  const layer: PageLayer = selected ?? {
    id: "", type: "image", bbox: { x: 0, y: 0, w: 0, h: 0 },
    typography: defaultTypography(), visible: true, opacity: 1,
  };
  host.className = "image-properties";
  const disabled = !selected || layer.locked || layer.imageMissing ? "disabled" : "";
  const rotation = layer.typography.rotation || 0;
  host.innerHTML = `
    <section class="image-property-section">
      <div class="image-property-heading"><span>Transform</span><button data-action="reset" ${disabled}>Reset</button></div>
      <div class="image-transform-grid">
        <label class="image-number">X<input data-field="x" type="number" value="${layer.bbox.x}" ${disabled}></label><span class="image-transform-divider"></span>
        <label class="image-number">Y<input data-field="y" type="number" value="${layer.bbox.y}" ${disabled}></label>
        <label class="image-number">W<input data-field="w" type="number" min="1" value="${layer.bbox.w}" ${disabled}></label>
        <button class="image-ratio ${lockRatio ? "active" : ""}" data-action="ratio" title="Lock aspect ratio" aria-label="Lock aspect ratio" aria-pressed="${lockRatio}" ${disabled}><i data-lucide="link"></i></button>
        <label class="image-number">H<input data-field="h" type="number" min="1" value="${layer.bbox.h}" ${disabled}></label>
        <label class="image-number">∠<input data-field="rotation" type="number" value="${rotation}" ${disabled}><span>°</span></label><span></span>
        <div class="image-transform-actions"><button data-action="rotate" title="Rotate 90°" aria-label="Rotate 90°" ${disabled}><i data-lucide="rotate-cw"></i></button><button data-action="flip-x" title="Flip horizontal" aria-label="Flip horizontal" ${disabled}><i data-lucide="flip-horizontal-2"></i></button><button data-action="flip-y" title="Flip vertical" aria-label="Flip vertical" ${disabled}><i data-lucide="flip-vertical-2"></i></button></div>
      </div>
    </section>
    <section class="image-property-section"><div class="image-property-heading"><span>Appearance</span></div>
      <div class="image-appearance"><div class="image-blend-picker"><select class="field-select image-blend-trigger" data-blend-select aria-label="Blend mode" ${disabled}>${["normal", "multiply", "screen", "overlay", "darken", "lighten", "soft-light", "difference"].map((mode) => `<option value="${mode}" ${mode === (layer.blendMode || "normal") ? "selected" : ""}>${mode.replace(/\b\w/g, (c) => c.toUpperCase()).replace("-", " ")}</option>`).join("")}</select></div>
      <label class="image-opacity"><span>Opacity <output>${Math.round(layer.opacity * 100)}%</output></span><input data-field="opacity" type="range" min="0" max="100" value="${Math.round(layer.opacity * 100)}" ${disabled}></label></div>
    </section>
    <section class="image-property-section image-adjustments"><div class="image-property-heading"><span>Adjustments</span><button data-action="adjust" aria-label="Open adjustments" ${disabled}>+</button></div>
      <div class="image-adjustment-row"><button data-action="curves" ${disabled}><i data-lucide="chart-spline"></i><span>Tone &amp; Curve</span></button><button data-action="toggle-curves" aria-label="Toggle curves" aria-pressed="${!!layer.imageAdjustments?.curves.enabled}" ${disabled}><i data-lucide="${layer.imageAdjustments?.curves.enabled ? "eye" : "eye-off"}"></i></button><button data-action="reset-curves" aria-label="Reset curves" ${disabled}><i data-lucide="rotate-ccw"></i></button></div>
      <div class="image-adjustment-row"><button data-action="color" ${disabled}><i data-lucide="sun"></i><span>Color &amp; Light</span></button><button data-action="toggle-color" aria-label="Toggle color adjustments" aria-pressed="${!!layer.imageAdjustments?.color.enabled}" ${disabled}><i data-lucide="${layer.imageAdjustments?.color.enabled ? "eye" : "eye-off"}"></i></button><button data-action="reset-color" aria-label="Reset color adjustments" ${disabled}><i data-lucide="rotate-ccw"></i></button></div>
    </section>`;

  const syncAdjustmentToggles = () => {
    for (const name of ["curves", "color"] as const) {
      const button = host.querySelector<HTMLButtonElement>(`[data-action="toggle-${name}"]`);
      if (!button) continue;
      const enabled = !!layer.imageAdjustments?.[name].enabled;
      if (button.getAttribute("aria-pressed") === String(enabled)) continue;
      button.setAttribute("aria-pressed", String(enabled));
      button.innerHTML = `<i data-lucide="${enabled ? "eye" : "eye-off"}"></i>`;
      createIcons({ root: button });
    }
  };
  if (activeAdjustments && activeAdjustments.layer === selected) activeAdjustments.sync = syncAdjustmentToggles;
  const commit = () => { canvas.render(); history.snapshot(); };
  host.querySelectorAll<HTMLInputElement>('input[data-field]').forEach((input) => {
    input.addEventListener("change", () => {
      const value = Number(input.value);
      if (!Number.isFinite(value)) return;
      const field = input.dataset.field;
      if (field === "rotation") layer.typography.rotation = value;
      else if (field === "opacity") layer.opacity = Math.max(0, Math.min(1, value / 100));
      else if (field === "x" || field === "y") layer.bbox[field] = value;
      else if (field === "w" || field === "h") {
        const old = layer.bbox[field];
        const next = Math.max(1, value);
        const other = field === "w" ? "h" : "w";
        if (lockRatio && old > 0) layer.bbox[other] = Math.max(1, layer.bbox[other] * next / old);
        layer.bbox[field] = next;
      }
      commit();
      buildImageSection(host);
    });
  });
  const blendSelect = host.querySelector<HTMLSelectElement>("[data-blend-select]");
  if (blendSelect) {
    createDropdown(blendSelect);
    blendSelect.addEventListener("change", () => {
      const value = blendSelect.value as NonNullable<PageLayer["blendMode"]>;
      if ((layer.blendMode || "normal") !== value) { layer.blendMode = value; commit(); }
    });
  }
  host.querySelectorAll<HTMLButtonElement>('[data-action]').forEach((button) => button.addEventListener("click", () => {
    switch (button.dataset.action) {
      case "adjust": case "curves": case "color": openAdjustments(layer, button.dataset.action === "curves" ? "curves" : button.dataset.action === "color" ? "color" : "basic", syncAdjustmentToggles); return;
      case "toggle-curves": { const a = layer.imageAdjustments ??= defaultImageAdjustments(); a.curves.enabled = !a.curves.enabled; commit(); break; }
      case "toggle-color": { const a = layer.imageAdjustments ??= defaultImageAdjustments(); a.color.enabled = !a.color.enabled; commit(); break; }
      case "reset-curves": { const a = layer.imageAdjustments ??= defaultImageAdjustments(); a.curves = defaultImageAdjustments().curves; commit(); break; }
      case "reset-color": { const a = layer.imageAdjustments ??= defaultImageAdjustments(); a.color = defaultImageAdjustments().color; a.basic = defaultImageAdjustments().basic; commit(); break; }
      case "ratio": lockRatio = !lockRatio; break;
      case "rotate": layer.typography.rotation = (layer.typography.rotation || 0) + 90; commit(); break;
      case "flip-x": layer.imageFlipX = !imageFlips(layer).x; commit(); break;
            case "flip-y": layer.imageFlipY = !imageFlips(layer).y; commit(); break;
      case "reset": {
        const original = layer.imageOriginalTransform;
        if (original) {
          layer.bbox = { ...original.bbox };
          layer.typography.rotation = original.rotation;
          layer.mirror = original.mirror;
          layer.imageFlipX = original.mirror === "horizontal";
          layer.imageFlipY = original.mirror === "vertical";
          commit();
        }
        break;
      }
    }
    if (["toggle-curves", "toggle-color", "reset-curves", "reset-color", "flip-x", "flip-y", "reset"].includes(button.dataset.action ?? "")) refreshImagePreview(layer);
    buildImageSection(host);
  }));
  createIcons({ root: host });
}

function openAdjustments(initialLayer: PageLayer, initialTab: "basic" | "color" | "curves", syncAdjustmentToggles: () => void): void {
  activeAdjustments?.close();
  let layer = initialLayer;
  let adjustments = layer.imageAdjustments ??= defaultImageAdjustments();
  let tab = initialTab;
  let channel: "rgb" | "r" | "g" | "b" = "rgb";
  const modal = document.createElement("div");
  modal.id = "image-adjust-modal";
  modal.className = "image-adjust-modal";
  modal.setAttribute("role", "dialog");
  modal.setAttribute("aria-label", "Image adjustments");
  document.body.appendChild(modal);
  let comparing = false;
  const stopCompare = () => { if (comparing) { layer.imageAdjustments = adjustments; comparing = false; canvas.render(); scheduleImagePreview(layer); } };
  const close = () => {
    stopCompare();
    document.removeEventListener("pointerdown", onOutsidePointerDown, true);
    modal.remove();
    if (activeAdjustments?.close === close) activeAdjustments = null;
  };
  const onOutsidePointerDown = (event: PointerEvent) => {
    if (event.target instanceof Node && !modal.contains(event.target)) {
      if (event.target instanceof Element && event.target.closest("#btn-undo, #btn-redo")) { stopCompare(); return; }
      close();
    }
  };
  activeAdjustments = {
    page: state.getActivePage(), layer, close, sync: syncAdjustmentToggles,
    rebind: (next) => {
      comparing = false;
      layer = next;
      adjustments = layer.imageAdjustments ??= defaultImageAdjustments();
      if (activeAdjustments?.close === close) activeAdjustments.layer = next;
      render();
    },
  };
  const sync = () => { if (activeAdjustments?.close === close) activeAdjustments.sync(); };
  document.addEventListener("pointerdown", onOutsidePointerDown, true);
  const syncPreview = () => { sync(); scheduleImagePreview(layer); };
  const commit = () => { canvas.render(); syncPreview(); history.snapshot(); };
  const render = () => {
    const controls: Array<[string, number, number, number]> = tab === "basic"
      ? [["exposure", adjustments.basic.exposure, -5, 5], ["brightness", adjustments.basic.brightness, -100, 100], ["contrast", adjustments.basic.contrast, -100, 100], ["saturation", adjustments.basic.saturation, -100, 100]]
      : [["temperature", adjustments.color.temperature, -100, 100], ["tint", adjustments.color.tint, -100, 100], ["hue", adjustments.color.hue, -180, 180]];
    modal.innerHTML = `<header><strong>Adjustments</strong><div><button data-modal="compare" title="Hold to compare original" aria-label="Hold to compare original">◉</button><button data-modal="reset" title="Reset adjustments">↺</button><button data-modal="close" aria-label="Close">×</button></div></header>
      <nav>${(["basic", "color", "curves"] as const).map((name) => `<button data-tab="${name}" class="${name === tab ? "active" : ""}">${name[0].toUpperCase() + name.slice(1)}</button>`).join("")}</nav>
      <div class="image-adjust-body">${tab !== "curves" ? controls.map(([name, value, min, max]) => `<label class="image-adjust-slider"><span>${name[0].toUpperCase() + name.slice(1)}<output>${value}</output></span><input type="range" class="${tab === "basic" ? "image-bipolar-range" : `image-gradient-range image-gradient-${name}`}" data-adjust="${name}" min="${min}" max="${max}" value="${value}"></label>`).join("") : `<div class="image-curve-channels">${(["rgb", "r", "g", "b"] as const).map((c) => `<button data-channel="${c}" class="${channel === c ? "active" : ""}">${c.toUpperCase()}</button>`).join("")}</div><div class="image-curve-presets">${["linear", "scurve", "fade", "brighten", "darken"].map((preset) => `<button data-preset="${preset}">${preset === "scurve" ? "S-Curve" : preset[0].toUpperCase() + preset.slice(1)}</button>`).join("")}</div><canvas class="image-curve" width="240" height="180" aria-label="Tone curve"></canvas><div class="image-curve-hint">Click to add a point. Double-click a point to remove it.</div>`}</div>`;
    modal.querySelector('[data-modal="close"]')?.addEventListener("click", close);
    const compare = modal.querySelector<HTMLButtonElement>('[data-modal="compare"]');
    compare?.addEventListener("pointerdown", () => { comparing = true; layer.imageAdjustments = undefined; canvas.render(); scheduleImagePreview(layer); });
    compare?.addEventListener("pointerup", stopCompare);
    compare?.addEventListener("pointerleave", stopCompare);
    compare?.addEventListener("pointercancel", stopCompare);
    modal.querySelector('[data-modal="reset"]')?.addEventListener("click", () => { layer.imageAdjustments = defaultImageAdjustments(); Object.assign(adjustments, layer.imageAdjustments); layer.imageAdjustments = adjustments; commit(); render(); });
    modal.querySelectorAll<HTMLButtonElement>("[data-tab]").forEach((button) => button.addEventListener("click", () => { tab = button.dataset.tab as typeof tab; render(); }));
    modal.querySelectorAll<HTMLInputElement>("[data-adjust]").forEach((input) => {
      if (tab === "basic") updateBipolarFill(input);
      input.addEventListener("input", () => {
        if (tab === "basic") updateBipolarFill(input);
        const key = input.dataset.adjust!;
        const target = tab === "basic" ? adjustments.basic : adjustments.color;
        (target as unknown as Record<string, number>)[key] = Number(input.value);
        if (tab === "color") adjustments.color.enabled = true;
        input.parentElement?.querySelector("output")?.replaceChildren(input.value);
        canvas.scheduleRender();
        syncPreview();
      });
      input.addEventListener("change", commit);
    });
    modal.querySelectorAll<HTMLButtonElement>("[data-channel]").forEach((button) => button.addEventListener("click", () => { channel = button.dataset.channel as typeof channel; render(); }));
    modal.querySelectorAll<HTMLButtonElement>("[data-preset]").forEach((button) => button.addEventListener("click", () => {
      const presets: Record<string, CurvePoint[]> = {
        linear: [{ x: 0, y: 0 }, { x: 255, y: 255 }],
        scurve: [{ x: 0, y: 0 }, { x: 64, y: 42 }, { x: 192, y: 214 }, { x: 255, y: 255 }],
        fade: [{ x: 0, y: 28 }, { x: 64, y: 74 }, { x: 192, y: 198 }, { x: 255, y: 235 }],
        brighten: [{ x: 0, y: 0 }, { x: 112, y: 156 }, { x: 255, y: 255 }],
        darken: [{ x: 0, y: 0 }, { x: 144, y: 98 }, { x: 255, y: 255 }],
      };
      adjustments.curves[channel] = presets[button.dataset.preset!].map((p) => ({ ...p }));
      adjustments.curves.enabled = true;
      commit(); render();
    }));
    const graph = modal.querySelector<HTMLCanvasElement>(".image-curve");
    if (graph) wireCurve(graph, adjustments, channel, commit, sync, () => scheduleImagePreview(layer));
  };
  render();
}

function wireCurve(graph: HTMLCanvasElement, adjustments: ImageAdjustments, channel: "rgb" | "r" | "g" | "b", commit: () => void, syncAdjustmentToggles: () => void, schedulePreview: () => void): void {
  const ctx = graph.getContext("2d");
  if (!ctx) return;
  const points = adjustments.curves[channel];
  const xy = (p: CurvePoint) => ({ x: p.x / 255 * graph.width, y: (1 - p.y / 255) * graph.height });
  const draw = () => {
    ctx.clearRect(0, 0, graph.width, graph.height);
    ctx.strokeStyle = "#42424d"; ctx.lineWidth = 1;
    for (let i = 1; i < 4; i++) { ctx.beginPath(); ctx.moveTo(graph.width * i / 4, 0); ctx.lineTo(graph.width * i / 4, graph.height); ctx.stroke(); ctx.beginPath(); ctx.moveTo(0, graph.height * i / 4); ctx.lineTo(graph.width, graph.height * i / 4); ctx.stroke(); }
    ctx.strokeStyle = channel === "r" ? "#ef4444" : channel === "g" ? "#22c55e" : channel === "b" ? "#3b82f6" : "#f1f1f5";
    ctx.beginPath(); points.forEach((p, i) => { const pos = xy(p); if (i) ctx.lineTo(pos.x, pos.y); else ctx.moveTo(pos.x, pos.y); }); ctx.stroke();
    points.forEach((p) => { const pos = xy(p); ctx.beginPath(); ctx.arc(pos.x, pos.y, 4, 0, Math.PI * 2); ctx.fillStyle = ctx.strokeStyle; ctx.fill(); });
  };
  let active = -1;
  let relocatedOnPointerDown = false;
  let relocatedOnFirstClick = false;
  const position = (event: PointerEvent | MouseEvent) => { const rect = graph.getBoundingClientRect(); return { x: Math.max(0, Math.min(255, Math.round((event.clientX - rect.left) / rect.width * 255))), y: Math.max(0, Math.min(255, Math.round((1 - (event.clientY - rect.top) / rect.height) * 255))) }; };
  const nearest = (point: CurvePoint) => points.findIndex((p) => Math.hypot(p.x - point.x, p.y - point.y) < 12);
  graph.addEventListener("pointerdown", (event) => {
    adjustments.curves.enabled = true;
    syncAdjustmentToggles();
    relocatedOnPointerDown = false;
    if (event.detail !== 2) relocatedOnFirstClick = false;
    const p = position(event);
    active = nearest(p);
    if (active < 0) {
      active = points.findIndex((point) => point.x === p.x);
      if (active >= 0) {
        points[active].y = p.y;
        relocatedOnPointerDown = true;
        canvas.render();
        schedulePreview();
      } else {
        points.push(p);
        points.sort((a, b) => a.x - b.x);
        active = points.indexOf(p);
      }
    }
    graph.setPointerCapture(event.pointerId);
    draw();
  });
  graph.addEventListener("pointermove", (event) => { if (active < 0) return; const p = position(event); points[active].y = p.y; if (active > 0 && active < points.length - 1) points[active].x = Math.max(points[active - 1].x + 1, Math.min(points[active + 1].x - 1, p.x)); draw(); canvas.scheduleRender(); schedulePreview(); });
  graph.addEventListener("pointerup", () => { if (active >= 0) { active = -1; commit(); } });
  graph.addEventListener("click", (event) => { if (event.detail === 1) relocatedOnFirstClick = relocatedOnPointerDown; });
  graph.addEventListener("dblclick", (event) => { if (relocatedOnFirstClick) { relocatedOnFirstClick = false; return; } const index = nearest(position(event)); if (index > 0 && index < points.length - 1) { points.splice(index, 1); draw(); commit(); } });
  draw();
}
