/** Lumina Tools Panel */
import { state } from "../state";
import * as i18n from "../i18n";
import { canvas } from "../canvas/index";
import { createIcons } from "./icons";
import { paintSettings, setPaintSize } from "../canvas/tools/paint/shared";
import { exitMaskEditMode } from "../canvas/tools/paint/mask-edit";
import { setSliderFill } from "./slider";
import { shortcuts, type ActionId } from "../shortcuts";
import { finishPerspectiveEdit } from "../canvas/tools/text/perspective-editor";

interface ToolItem {
  id:
    | "crop"
    | "select"
    | "lasso"
    | "rect"
    | "pen"
    | "text"
    | "brush"
    | "clone-stamp"
    | "eraser"
    | "bucket"
    | "eyedropper";
  icon: string;
  titleKey: string;
  shortcut?: ActionId;
}

export const tools = {
  _items: [
    { id: "crop", icon: "crop", titleKey: "tools.crop" },
    { id: "select", icon: "mouse-pointer-2", titleKey: "tools.select", shortcut: "toolSelect" },
    { id: "lasso", icon: "lasso", titleKey: "tools.lasso", shortcut: "toolLasso" },
    { id: "rect", icon: "square-dashed", titleKey: "tools.rect", shortcut: "toolRect" },
    { id: "pen", icon: "pen-tool", titleKey: "tools.pen", shortcut: "toolPen" },
    { id: "text", icon: "type", titleKey: "tools.text", shortcut: "toolText" },
    { id: "brush", icon: "brush", titleKey: "tools.brush", shortcut: "toolBrush" },
    { id: "clone-stamp", icon: "stamp", titleKey: "tools.cloneStamp", shortcut: "toolCloneStamp" },
    { id: "eraser", icon: "eraser", titleKey: "tools.eraser", shortcut: "toolEraser" },
    { id: "bucket", icon: "paint-bucket", titleKey: "tools.bucket", shortcut: "toolBucket" },
    { id: "eyedropper", icon: "pipette", titleKey: "tools.eyedropper", shortcut: "toolEyedropper" },
  ] as ToolItem[],

  init(): void {
    const panel = document.getElementById("tools-panel");
    if (!panel) return;
    panel.innerHTML = "";

    this._items.forEach((item) => {
      const btn = document.createElement("button");
      btn.className =
        "tool-btn" + (item.id === state.activeTool ? " active" : "");
      btn.innerHTML = '<i data-lucide="' + item.icon + '"></i>';
      btn.title = this.toolTitle(item);
      btn.dataset.tool = item.id;
      btn.addEventListener("click", () => {
        tools.setActive(item.id);
      });
      panel.appendChild(btn);
    });

    // Separator
    const sep = document.createElement("div");
    sep.className = "w-6 h-px bg-surface-3 my-1";
    panel.appendChild(sep);

    // Keyboard shortcuts handled by shortcuts.bindGlobal()

    createIcons();
  },

  setActive(toolId: string): void {
    if (state.editingPerspectiveLayerId && state.activeTool !== toolId) finishPerspectiveEdit();
    state.activeTool = toolId as never;
    const isPaint =
      toolId === "brush" ||
      toolId === "clone-stamp" ||
      toolId === "eraser" ||
      toolId === "bucket" ||
      toolId === "eyedropper";
    if (!isPaint && state.editingMaskId) {
      exitMaskEditMode();
    }

    document.querySelectorAll<HTMLElement>(".tool-btn").forEach((btn) => {
      btn.classList.toggle("active", btn.dataset.tool === toolId);
    });

    const item = tools._items.find((tool) => tool.id === toolId);
    const label = i18n.t(item?.titleKey || "tools.select");
    const statusTool = document.getElementById("status-tool");
    if (statusTool) statusTool.textContent = label;

    // Update cursor — all paint tools hide the OS cursor (the custom
    // #paint-cursor div renders crosshair/icon/circle instead).
    const container = document.getElementById("canvas-container");
    const cursors: Record<string, string> = {
      lasso: "none",
      rect: "none",
      pen: "none",
      select: "default",
      text: "text",
      brush: "none",
      "clone-stamp": "none",
      eraser: "none",
      bucket: "none",
      eyedropper: "none",
    };
    if (container) container.style.cursor = cursors[toolId] || "default";

    if (canvas && canvas.onToolChange) canvas.onToolChange(toolId);
    canvas.render();
  },

  toolTitle(item: ToolItem): string {
    const shortcut = item.shortcut ? shortcuts.get(item.shortcut) : null;
    return shortcut ? `${i18n.t(item.titleKey)} (${shortcut})` : i18n.t(item.titleKey);
  },

  refreshTitles(): void {
    this._items.forEach((item) => {
      const button = document.querySelector<HTMLElement>(
        `.tool-btn[data-tool="${item.id}"]`,
      );
      if (button) button.title = this.toolTitle(item);
    });
  },

  /** [ and ] — resize the brush ±1px (Photoshop behavior). */
  adjustBrushSize(dir: number): void {
    if (
      state.activeTool !== "brush" &&
      state.activeTool !== "clone-stamp" &&
      state.activeTool !== "eraser" &&
      state.activeTool !== "bucket"
    )
      return;
    const step = Math.max(1, Math.round(paintSettings().size * 0.1));
    setPaintSize(paintSettings().size + dir * step);
    // Live-update the options bar value label
    const el = document.getElementById("paint-options");
    const sizeInput = el?.querySelector<HTMLInputElement>("#paint-size");
    const label = el?.querySelector<HTMLElement>("#paint-size-value");
    if (sizeInput) {
      sizeInput.value = String(paintSettings().size);
      setSliderFill(sizeInput);
    }
    if (label) {
      if (label instanceof HTMLInputElement) {
        label.value = String(Math.round(paintSettings().size));
      } else {
        label.textContent = String(Math.round(paintSettings().size));
      }
    }
  },
};
