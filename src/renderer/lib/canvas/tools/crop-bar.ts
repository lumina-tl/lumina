import * as i18n from "../../i18n";
import { createIcons } from "../../ui/icons";

let bar: HTMLDivElement | null = null;

export function showCropBar(finish: (apply: boolean) => void): void {
  hideCropBar();
  const container = document.getElementById("canvas-container");
  if (!container) return;
  bar = document.createElement("div");
  bar.className = "text-format-bar crop-bar";
  bar.setAttribute("role", "toolbar");
  for (const [key, icon, apply] of [["crop.apply", "check", true], ["crop.cancel", "x", false]] as const) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "text-format-btn crop-bar-btn";
    const glyph = document.createElement("i");
    glyph.dataset.lucide = icon;
    glyph.className = "w-3.5 h-3.5 shrink-0";
    const label = document.createElement("span");
    label.textContent = i18n.t(key);
    button.append(glyph, label);
    button.addEventListener("click", () => finish(apply));
    bar.appendChild(button);
  }
  container.appendChild(bar);
  createIcons({ root: bar });
  bar.style.display = "flex";
}

export function positionCropBar(x: number, y: number, width: number, height: number): void {
  const container = document.getElementById("canvas-container");
  if (!bar || !container) return;
  const gap = 20;
  const margin = 8;
  const bw = bar.offsetWidth;
  const bh = bar.offsetHeight;
  const cw = container.clientWidth;
  const ch = container.clientHeight;
  const clamp = (value: number, max: number) => Math.max(margin, Math.min(Math.max(margin, max - margin), value));
  const centered = clamp(x + (width - bw) / 2, cw - bw);
  const candidates = [
    { left: centered, top: y - gap - bh },
    { left: centered, top: y + height + gap },
    { left: x - gap - bw, top: clamp(y + (height - bh) / 2, ch - bh) },
    { left: x + width + gap, top: clamp(y + (height - bh) / 2, ch - bh) },
  ];
  const placement = candidates.find((p) => p.left >= margin && p.top >= margin && p.left + bw <= cw - margin && p.top + bh <= ch - margin);
  // If no outside position fits, place the bar inside the visible crop, away from its edges.
  const left = placement?.left ?? clamp(x + (width - bw) / 2, cw - bw);
  const top = placement?.top ?? clamp(Math.max(y + gap, margin), ch - bh);
  bar.style.transform = "none";
  bar.style.left = `${left}px`;
  bar.style.top = `${top}px`;
}

export function hideCropBar(): void {
  bar?.remove();
  bar = null;
}
