/** Lumina Shortcuts — Keybinding Manager */
import * as storage from "./storage";
import * as i18n from "./i18n";
import { history } from "./history";
import { tools } from "./ui/tools";
import { canvas } from "./canvas/index";
import { project } from "./project";
import { state } from "./state";
import { exitMaskEditMode } from "./canvas/tools/paint/mask-edit";
import * as exportModule from "./export";
import { beginPerspectiveEdit } from "./canvas/tools/text/perspective-editor";
import { cycleLayout } from "./sidebar/type-section/layout-strip";

export type ActionId =
  | "undo"
  | "redo"
  | "copy"
  | "cut"
  | "paste"
  | "openProject"
  | "save"
  | "saveAs"
  | "export"
  | "exportAll"
  | "toolSelect"
  | "toolLasso"
  | "toolRect"
  | "toolPen"
  | "toolText"
  | "perspective"
  | "toolBrush"
  | "toolCloneStamp"
  | "toolEraser"
  | "toolBucket"
  | "toolEyedropper"
  | "brushSizeDown"
  | "brushSizeUp"
  | "nextLayout"
  | "prevLayout"
  | "zoomIn"
  | "zoomOut"
  | "zoomFit"
  | "toggleBeforeAfter";

export const shortcuts = {
  defaults: {
    undo: "Ctrl+Z",
    redo: "Ctrl+Shift+Z",
    copy: "Ctrl+C",
    cut: "Ctrl+X",
    paste: "Ctrl+V",
    openProject: "Ctrl+O",
    save: "Ctrl+S",
    saveAs: "Ctrl+Shift+S",
    export: "Ctrl+E",
    exportAll: "Ctrl+Shift+E",
    toolSelect: "V",
    toolLasso: "L",
    toolRect: "R",
    toolPen: "P",
    toolText: "T",
    perspective: "Shift+P",
    toolBrush: "B",
    toolCloneStamp: "S",
    toolEraser: "E",
    toolBucket: "G",
    toolEyedropper: "I",
    brushSizeDown: "[",
    brushSizeUp: "]",
    nextLayout: "Alt+]",
    prevLayout: "Alt+[",
    zoomIn: "Ctrl+=",
    zoomOut: "Ctrl+-",
    zoomFit: "Ctrl+0",
    toggleBeforeAfter: "\\",
  } as Record<ActionId, string>,
  _custom: {} as Partial<Record<ActionId, string>>,

  init(): void {
    try {
      this._custom = JSON.parse(
        storage.getItem("lumina-shortcuts") || "{}",
      );
    } catch {
      this._custom = {};
    }
  },

  /** Get effective binding for an action id */
  get(action: ActionId): string | null {
    return this._custom[action] || this.defaults[action] || null;
  },

  isDefault(action: ActionId): boolean {
    return !this._custom[action];
  },

  set(action: ActionId, combo: string): void {
    if (!combo || combo === this.defaults[action]) {
      delete this._custom[action];
    } else {
      this._custom[action] = combo;
    }
    storage.setItem("lumina-shortcuts", JSON.stringify(this._custom));
    this.updateHeaderTitles();
  },

  resetAll(): void {
    this._custom = {};
    storage.removeItem("lumina-shortcuts");
    this.updateHeaderTitles();
  },

  /** Find action bound to a combo (for conflict detection) */
  findByCombo(combo: string): ActionId | null {
    let found: ActionId | null = null;
    (Object.keys(this.defaults) as ActionId[]).forEach((a) => {
      if ((shortcuts.get(a) as string).toLowerCase() === combo.toLowerCase())
        found = a;
    });
    return found;
  },

  /** Normalize a KeyboardEvent into a combo string */
  eventToCombo(e: KeyboardEvent): string | null {
    const parts: string[] = [];
    if (e.ctrlKey || e.metaKey) parts.push("Ctrl");
    if (e.altKey) parts.push("Alt");
    if (e.shiftKey) parts.push("Shift");
    let key = e.key;
    if (["Control", "Shift", "Alt", "Meta"].indexOf(key) === -1) {
      key = key.length === 1 ? key.toUpperCase() : key;
      parts.push(key);
      return parts.join("+");
    }
    return null; // only modifiers pressed
  },

  /** Global keydown dispatch — call once from init */
  bindGlobal(): void {
    const isImageFile = (file: File): boolean =>
      file.type.startsWith("image/") || /\.(png|jpe?g|gif|webp|bmp|tiff?)$/i.test(file.name);
    const importImageFile = (file: File): void => {
      const reader = new FileReader();
      reader.onload = () => {
        if (typeof reader.result === "string") canvas.pasteExternalImage(reader.result);
      };
      reader.readAsDataURL(file);
    };
    document.addEventListener("paste", (e) => {
      const target = e.target as HTMLElement | null;
      const items = Array.from(e.clipboardData?.items ?? []);
      if (target?.isContentEditable || ["INPUT", "TEXTAREA"].includes(target?.tagName ?? "")) return;
      const imageItem = items.find((item) => item.kind === "file" && item.type.startsWith("image/"));
      const file = imageItem?.getAsFile() ?? Array.from(e.clipboardData?.files ?? []).find(isImageFile);
      if (file && isImageFile(file)) {
        e.preventDefault();
        e.stopImmediatePropagation();
        importImageFile(file);
        return;
      }
      if (Array.from(e.clipboardData?.types ?? []).includes("text/html") && e.clipboardData?.getData("text/html").includes("lumina-layer-clipboard")) {
        e.preventDefault();
        e.stopImmediatePropagation();
        canvas.pasteLayers();
      }
    }, true);
    document.addEventListener("dragover", (e) => {
      const transfer = e.dataTransfer;
      if (
        Array.from(transfer?.types ?? []).includes("Files") ||
        Array.from(transfer?.files ?? []).some(isImageFile)
      ) {
        e.preventDefault();
        if (transfer) transfer.dropEffect = "copy";
      }
    }, true);
    document.addEventListener("drop", (e) => {
      const images = Array.from(e.dataTransfer?.files ?? []).filter(isImageFile);
      if (!images.length) return;
      e.preventDefault();
      images.forEach(importImageFile);
    }, true);
    document.addEventListener("keydown", function (e) {
      if (!state.editingPerspectiveLayerId) return;
      const combo = shortcuts.eventToCombo(e)?.toLowerCase();
      if (combo && combo === shortcuts.get("undo")?.toLowerCase()) { e.preventDefault(); e.stopImmediatePropagation(); history.undo(); }
      else if (combo && combo === shortcuts.get("redo")?.toLowerCase()) { e.preventDefault(); e.stopImmediatePropagation(); }
    }, true);
    document.addEventListener("keydown", function (e) {
      // Don't hijack typing in inputs
      const target = e.target as HTMLElement;
      const tag = target.tagName;
      if (target instanceof HTMLInputElement && target.type === "range" && target.closest("#image-adjust-modal")) {
        const combo = shortcuts.eventToCombo(e)?.toLowerCase();
        if (combo && combo === (shortcuts.get("undo") as string).toLowerCase()) { e.preventDefault(); history.undo(); return; }
        if (combo && combo === (shortcuts.get("redo") as string).toLowerCase()) { e.preventDefault(); history.redo(); return; }
      }
      if (
        tag === "INPUT" ||
        tag === "TEXTAREA" ||
        tag === "SELECT" ||
        target.isContentEditable
      ) return;

      if (e.key === "Escape" && state.editingMaskId) {
        e.preventDefault();
        exitMaskEditMode();
        return;
      }

      const combo = shortcuts.eventToCombo(e);
      if (!combo) return;

      const actions: Record<ActionId, () => void> = {
        undo: function () {
          history.undo();
        },
        redo: function () {
          history.redo();
        },
        copy: function () {
          canvas.copySelectedLayers();
        },
        cut: function () {
          canvas.cutSelectedLayers();
        },
        paste: function () {
          canvas.pasteLayers();
        },
        openProject: function () {
          project.open();
        },
        save: function () {
          project.save();
        },
        saveAs: function () {
          project.saveAs();
        },
        export: function () {
          exportModule.open();
        },
        exportAll: function () {
          exportModule.openAll();
        },
        toolSelect: function () {
          tools.setActive("select");
        },
        toolLasso: function () {
          tools.setActive("lasso");
        },
        toolRect: function () {
          tools.setActive("rect");
        },
        toolPen: function () {
          tools.setActive("pen");
        },
        toolText: function () {
          tools.setActive("text");
        },
        perspective: function () {
          const page = state.getActivePage();
          const ids = page?._selectedLayerIds?.length ? page._selectedLayerIds : page?._selectedLayerId ? [page._selectedLayerId] : [];
          const layer = ids.length === 1 ? page?.layers.find((item) => item.id === ids[0]) : undefined;
          if (layer && !layer.locked && (layer.type === "text-free" || layer.type === "text-dialogue" || layer.type === "image" || layer.type === "shape")) beginPerspectiveEdit(layer);
        },
        toolBrush: function () {
          tools.setActive("brush");
        },
        toolCloneStamp: function () {
          tools.setActive("clone-stamp");
        },
        toolEraser: function () {
          tools.setActive("eraser");
        },
        toolBucket: function () {
          tools.setActive("bucket");
        },
        toolEyedropper: function () {
          tools.setActive("eyedropper");
        },
        brushSizeDown: function () {
          tools.adjustBrushSize(-1);
        },
        brushSizeUp: function () {
          tools.adjustBrushSize(1);
        },
        nextLayout: function () { cycleLayout(1); },
        prevLayout: function () { cycleLayout(-1); },
        zoomIn: function () {
          canvas.zoomIn();
        },
        zoomOut: function () {
          canvas.zoomOut();
        },
        zoomFit: function () {
          canvas.zoomReset();
        },
        toggleBeforeAfter: function () {
          canvas.toggleBeforeAfter();
        },
      };

      for (const action of Object.keys(actions) as ActionId[]) {
        if (
          (shortcuts.get(action) as string).toLowerCase() ===
          combo.toLowerCase()
        ) {
          if (action === "paste" && combo.toLowerCase() === "ctrl+v") return;
          e.preventDefault();
          actions[action]();
          return;
        }
      }
    });
  },

  /** Sync header button tooltips with current bindings */
  updateHeaderTitles(): void {
    tools.refreshTitles();
    const undoBtn = document.getElementById("btn-undo");
    if (undoBtn)
      undoBtn.title = i18n
        .t("header.undo")
        .replace("Ctrl+Z", this.get("undo") as string);
    const redoBtn = document.getElementById("btn-redo");
    if (redoBtn)
      redoBtn.title = i18n
        .t("header.redo")
        .replace("Ctrl+Shift+Z", this.get("redo") as string);
  },
};
