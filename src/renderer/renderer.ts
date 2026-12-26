/* ── Lumina Renderer Entry Point ── */
import * as L from "./lib/state";
import * as i18n from "./lib/i18n";
import * as storage from "./lib/storage";
import { ui } from "./lib/ui";
import { history } from "./lib/history";
import { shortcuts } from "./lib/shortcuts";
import { tools } from "./lib/ui/tools";
import { pipeline } from "./lib/pipeline";
import { DET_BOXES_AFTER_INPAINT_KEY } from "./lib/pipeline/inpaint";
import { settings } from "./lib/settings";
import { initMcpRelay, isMcpSessionActive } from "./lib/mcp/relay";
import { models } from "./lib/models";
import { canvas } from "./lib/canvas/index";
import { sidebar } from "./lib/sidebar";
import { setRendererImport } from "./lib/canvas/pages";
// Side-effect imports: attach real implementations onto the `canvas`
// object. Must come AFTER canvas/index so `canvas` is initialized
// (importing them from inside canvas/index would hit a TDZ error).
import "./lib/canvas/render";
import "./lib/canvas/detection/groups";
import "./lib/canvas/detection/selection";
import "./lib/canvas/detection/mutations";
import "./lib/canvas/layers/layers";
import "./lib/canvas/layers/masks";
import "./lib/canvas/viewport";
import { initScrollbars } from "./lib/canvas/scrollbar";
import { bindHoverCursor } from "./lib/canvas/cursor";
import { bindTextTool } from "./lib/canvas/tools/text";
import { isFormatBarEnabled, setFormatBarEnabled } from "./lib/canvas/tools/text/format-bar";
import { bindSelectTool } from "./lib/canvas/tools/select";
import { bindPenTool } from "./lib/canvas/tools/pen";
import { bindPaintTool } from "./lib/canvas/tools/paint";
import { initPaintOptions } from "./lib/canvas/tools/paint/options";
import { loadSystemFonts } from "./lib/utils/font-loader";
import { createIcons } from "./lib/ui/icons";
import { project, handleCloseRequest } from "./lib/project";
import * as exportModule from "./lib/export";
import * as autosave from "./lib/project/autosave";
import * as landing from "./lib/ui/landing";
import { pipelineBar } from "./lib/ui/pipeline-bar";
import {
  importImages,
  importImageFolder,
  openImagePaths,
} from "./lib/project/page-loader";
import { initAutoUpdate } from "./lib/ui/auto-update";
import { markDirty, updateDirtyUI, setDirtyListener } from "./lib/project/dirty";
import { resourceMonitor } from "./lib/ui/resource-monitor";
import { discordPresence } from "./lib/ui/discord-presence";
import { fontMarketModal } from "./lib/font-market/modal";
import {
  openChangelogModal,
  checkAutoOpenChangelog,
} from "./lib/ui/changelog-modal";

// Expose for page strip "+" button
setRendererImport(importImages, importImageFolder);

// ── Model check on startup (CHECK ONLY — downloads are manual) ──
async function checkModels(): Promise<void> {
  await models.refreshRuntime();
  if (models.isBusy()) return;
  models.refreshDevice();
  models.check().then(function (list) {
    if (list.length && list.some((m) => !m.ready)) {
      ui.toast(i18n.t("models.warning"), "warn", 6000);
    }
  });
}

function initMenuBar(): void {
  const menuBar = document.getElementById("menu-bar");
  if (!menuBar) return;

  let isAnyMenuOpen = false;

  const closeMenus = () => {
    isAnyMenuOpen = false;
    document
      .querySelectorAll(".menu-dropdown")
      .forEach((d) => d.classList.add("hidden"));
    document
      .querySelectorAll(".menu-trigger")
      .forEach((t) => t.classList.remove("active"));
  };

  const toggleMenu = (triggerId: string, dropdownId: string) => {
    const dropdown = document.getElementById(dropdownId);
    const trigger = document.getElementById(triggerId);
    if (!dropdown || !trigger) return;

    const isOpen = !dropdown.classList.contains("hidden");
    closeMenus();

    if (!isOpen) {
      dropdown.classList.remove("hidden");
      trigger.classList.add("active");
      isAnyMenuOpen = true;
    }
  };

  const openMenu = (triggerId: string, dropdownId: string) => {
    const dropdown = document.getElementById(dropdownId);
    const trigger = document.getElementById(triggerId);
    if (!dropdown || !trigger) return;

    closeMenus();
    dropdown.classList.remove("hidden");
    trigger.classList.add("active");
    isAnyMenuOpen = true;
  };

  document
    .getElementById("menu-file-trigger")
    ?.addEventListener("click", (e) => {
      e.stopPropagation();
      toggleMenu("menu-file-trigger", "menu-file-dropdown");
    });

  document
    .getElementById("menu-edit-trigger")
    ?.addEventListener("click", (e) => {
      e.stopPropagation();
      toggleMenu("menu-edit-trigger", "menu-edit-dropdown");
    });

  document
    .getElementById("menu-view-trigger")
    ?.addEventListener("click", (e) => {
      e.stopPropagation();
      toggleMenu("menu-view-trigger", "menu-view-dropdown");
    });

  document
    .getElementById("menu-help-trigger")
    ?.addEventListener("click", (e) => {
      e.stopPropagation();
      toggleMenu("menu-help-trigger", "menu-help-dropdown");
    });

  document
    .getElementById("menu-file-trigger")
    ?.addEventListener("mouseenter", () => {
      if (isAnyMenuOpen) openMenu("menu-file-trigger", "menu-file-dropdown");
    });

  document
    .getElementById("menu-edit-trigger")
    ?.addEventListener("mouseenter", () => {
      if (isAnyMenuOpen) openMenu("menu-edit-trigger", "menu-edit-dropdown");
    });

  document
    .getElementById("menu-view-trigger")
    ?.addEventListener("mouseenter", () => {
      if (isAnyMenuOpen) openMenu("menu-view-trigger", "menu-view-dropdown");
    });

  document
    .getElementById("menu-help-trigger")
    ?.addEventListener("mouseenter", () => {
      if (isAnyMenuOpen) openMenu("menu-help-trigger", "menu-help-dropdown");
    });

  const formatBarItem = document.getElementById("menu-format-bar");
  formatBarItem?.setAttribute("aria-checked", String(isFormatBarEnabled()));
  formatBarItem?.addEventListener("click", () => setFormatBarEnabled(!isFormatBarEnabled()));

  document.querySelectorAll(".menu-item").forEach((item) => {
    item.addEventListener("click", () => {
      closeMenus();
    });
  });

  document.getElementById("menu-font-market")?.addEventListener("click", () => {
    fontMarketModal.open();
  });

  document.getElementById("menu-settings")?.addEventListener("click", () => {
    settings.open();
  });

  document.getElementById("menu-changelog")?.addEventListener("click", () => {
    openChangelogModal();
  });

  document.addEventListener("click", (e) => {
    if (!(e.target as HTMLElement).closest("#menu-bar")) {
      closeMenus();
    }
  });

  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") {
      closeMenus();
    }
  });
}

// ── Init modules ──
i18n.init().then(function () {
  initMenuBar();
  pipelineBar.init();

  // ── Landing welcome screen (recents + quick actions) ──
  landing.init({
    importImages: () => isMcpSessionActive() ? Promise.resolve() : importImages(),
    importFolder: () => isMcpSessionActive() ? Promise.resolve() : importImageFolder(),
    openProject: (path?: string) => isMcpSessionActive() ? Promise.resolve() : project.open(path),
    openImagePath: (path: string) => isMcpSessionActive() ? Promise.resolve() : openImagePaths([path]),
  });

  // ── Wire buttons ──
  document
    .getElementById("btn-import")!
    .addEventListener("click", () => { if (!isMcpSessionActive()) void importImages(); });
  document.getElementById("btn-open")!.addEventListener("click", function () {
    if (isMcpSessionActive()) return;
    project.open();
  });
  document
    .getElementById("btn-back-to-landing")!
    .addEventListener("click", function () {
      void project.backToLanding();
    });
  document.getElementById("btn-save")!.addEventListener("click", function () {
    project.save();
  });
  document
    .getElementById("btn-save-as")!
    .addEventListener("click", function () {
      project.saveAs();
    });
  document.getElementById("btn-export")!.addEventListener("click", function () {
    exportModule.open();
  });
  document
    .getElementById("btn-export-all")!
    .addEventListener("click", function () {
      exportModule.openAll();
    });
  document
    .getElementById("btn-export-ocr")!
    .addEventListener("click", function () {
      exportModule.exportOcrText();
    });

  // ── Auto-update: show an update button when a newer published version
  //    exists. Click → download (progress reuses the model-download bar),
  //    click again once downloaded → install & relaunch.
  initAutoUpdate();

  document.getElementById("btn-detect")!.addEventListener("click", function () {
    pipeline.runDetection();
  });

  document.getElementById("btn-ocr")!.addEventListener("click", function () {
    pipeline.runOcr();
  });

  document
    .getElementById("btn-translate")!
    .addEventListener("click", function () {
      pipeline.runTranslate();
    });

  document
    .getElementById("btn-inpaint")!
    .addEventListener("click", function () {
      pipeline.runInpaint();
    });

  document
    .getElementById("btn-toggle-boxes")!
    .addEventListener("click", function () {
      L.state.showDetBoxes = !L.state.showDetBoxes;
      const activePage = L.state.getActivePage();
      if (activePage) markDirty();
      if (activePage && activePage.inpaintMasks.length > 0) {
        storage.setItem(
          DET_BOXES_AFTER_INPAINT_KEY,
          L.state.showDetBoxes ? "true" : "false",
        );
      }
      canvas.updateBoxToggle();
      canvas.render();
    });

  // ── Undo / Redo buttons ──
  document.getElementById("btn-undo")!.addEventListener("click", function () {
    history.undo();
  });
  document.getElementById("btn-redo")!.addEventListener("click", function () {
    history.redo();
  });

  // ── Settings modal ──
  shortcuts.init();
  shortcuts.bindGlobal();
  settings.init();
  initMcpRelay();
  autosave.start();
  // Photoshop-style unsaved-changes check before the window closes
  window.lumina.onRequestCloseCheck(function () {
    handleCloseRequest();
  });
  document
    .getElementById("btn-settings")!
    .addEventListener("click", function () {
      settings.open();
    });
  // Warning shortcut → open Settings on the Models tab
  document.getElementById("btn-models")!.addEventListener("click", function () {
    settings.open("models");
  });

  tools.init();
  ui.initResize();
  canvas.initBindings();
  initScrollbars();
  bindHoverCursor();
  bindTextTool();
  bindSelectTool();
  bindPenTool();
  bindPaintTool();
  initPaintOptions();
  sidebar.render();

  setDirtyListener(updateDirtyUI);
  updateDirtyUI();

  createIcons();
  resourceMonitor.init();
  discordPresence.init();

  // ── Load system fonts via IPC + register as FontFaces ──
  // Rebuild the sidebar afterwards so the font dropdown gets populated
  // (it renders before fonts arrive on first paint).
  loadSystemFonts()
    .then(function () {
      sidebar.render();
    })
    .catch(function () {});

  // ── Model check on startup ──
  setTimeout(checkModels, 1500);
  // CUDA runtime state (missing/ready/error) — also gates model buttons.
  void models.refreshRuntime();

  // ── .lmi file association: open projects handed over by the OS ──
  // Second instance launched while the app is running → main pushes the path
  window.lumina.onOpenProjectRequest(function (p) {
    void project.open(p);
  });
  // First launch launched with a .lmi path → pull it once
  window.lumina
    .getPendingOpenPath()
    .then(function (p) {
      if (p) void project.open(p);
    })
    .catch(function () {});

  // ── Auto-popup Changelog & Developer Notes if newer app version ──
  checkAutoOpenChangelog();
});

// ── Language picker removed — interface language is set in Settings → General ──

document.addEventListener("click", function () {
  const dd = document.getElementById("lang-dropdown");
  if (dd) dd.classList.add("hidden");
});
