/** App entry — boot, window, backend, handlers. */
import { app, BrowserWindow, clipboard, dialog, ipcMain, Menu } from "electron";
import { loadEnvFile } from "./backend/env";

loadEnvFile();

// Configure Wayland/X11 auto-detection on Linux before app readiness.
if (process.platform === "linux") {
  const ozoneHint =
    process.env.LUMINA_OZONE_PLATFORM ||
    process.env.ELECTRON_OZONE_PLATFORM_HINT ||
    "auto";
  app.commandLine.appendSwitch("ozone-platform-hint", ozoneHint);
  app.commandLine.appendSwitch(
    "enable-features",
    "WaylandWindowDecorations,UseOzonePlatform",
  );
  app.commandLine.appendSwitch("enable-wayland-ime");
  app.commandLine.appendSwitch("disable-dev-shm-usage");
  if (process.env.LUMINA_NO_SANDBOX === "1") {
    app.commandLine.appendSwitch("no-sandbox");
  }
  if (process.env.LUMINA_DISABLE_GPU === "1") {
    app.disableHardwareAcceleration();
  }
}
import { IPC } from "../shared/bridge";
import { send } from "./core/ipc";
import { onDownloadBusyChange } from "./core/mutex";
import {
  createWindow,
  findLumiPath,
  focusWindow,
  getWindow,
  setPendingOpenPath,
} from "./core/window";
import { clearExtractedCache, prepareCache } from "./backend/cache";
import { isBackendRunning, spawnBackend, stopBackend } from "./backend/spawn";
import { registerApiHandlers } from "./backend/proxy";
import { registerConfigHandlers } from "./system/config";
import { registerSecretHandlers } from "./system/secrets";
import { registerFontHandlers } from "./system/fonts";
import { registerFontMarketHandlers } from "./system/font-market";
import { registerTranslationHandlers } from "./system/translations";
import { registerUpdaterHandlers } from "./system/updater";
import { registerDeviceHandlers } from "./models/device";
import { registerDownloadHandlers } from "./models/downloads";
import {
  ensureBaseRuntime,
  ensureCudaRuntime,
  registerRuntimeHandlers,
} from "./models/runtime/installer";
import {
  hasBundledPython,
  installerVariant,
  isBaseRuntimeReady,
  isCudaRuntimeReady,
} from "./models/runtime/variant";
import { registerImportHandlers } from "./library/imports";
import { registerRecentHandlers } from "./library/recents";
import { registerProjectHandlers } from "./library/project";
import { registerExportHandlers } from "./library/export";
import { registerTempCacheHandlers } from "./library/temp-cache";
import { registerDiscordPresence } from "./system/discord-presence";
import { log, registerLogHandler } from "./core/logger";
import { registerMcpHandlers, stopMcpServer } from "./mcp/server";

/** Wire all IPC handlers for a new window. */
const INTERNAL_LAYER_MARKER = "<!-- lumina-layer-clipboard -->";

function registerClipboardHandlers(): void {
  ipcMain.handle(IPC.clipboardWriteLayer, (_event, text: string) => {
    const safeText = typeof text === "string" ? text : "";
    clipboard.write({
      text: safeText,
      html: `${safeText.replace(/[&<>]/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" })[char] as string)}${INTERNAL_LAYER_MARKER}`,
    });
  });
  ipcMain.handle(IPC.clipboardRead, () => {
    const formats = clipboard.availableFormats();
    const image = clipboard.readImage();
    const isInternal = formats.includes("text/html") && clipboard.readHTML().includes(INTERNAL_LAYER_MARKER);
    if (!image.isEmpty()) return { type: "image", dataUrl: image.toDataURL() };
    return isInternal ? { type: "lumina-layer" } : null;
  });
}

function registerAll(win: BrowserWindow): void {
  registerApiHandlers();
  registerDeviceHandlers();
  registerDownloadHandlers(win);
  registerRuntimeHandlers(win);
  registerSecretHandlers();
  registerConfigHandlers();
  registerFontHandlers();
  registerFontMarketHandlers();
  registerTranslationHandlers();
  registerUpdaterHandlers(win);
  registerProjectHandlers();
  registerExportHandlers();
  registerTempCacheHandlers();
  registerImportHandlers(win);
  registerRecentHandlers();
  registerMcpHandlers(win);
}

function bootWindow(): BrowserWindow {
  const win = createWindow();
  registerAll(win);
  return win;
}

onDownloadBusyChange((busy) => send(getWindow(), IPC.runtimeBusy, busy));

app.whenReady().then(async () => {
  Menu.setApplicationMenu(null);
  registerLogHandler();
  registerClipboardHandlers();
  registerDiscordPresence();

  const gotLock = app.requestSingleInstanceLock();
  if (!gotLock) {
    app.quit();
    return;
  }
  app.on("second-instance", (_e, argv) => {
    focusWindow(findLumiPath(argv));
  });

  setPendingOpenPath(findLumiPath(process.argv.slice(1)));

  prepareCache();
  const canStartBackendNow =
    !app.isPackaged || hasBundledPython() || isBaseRuntimeReady();

  if (canStartBackendNow) {
    try {
      await spawnBackend();
    } catch (err) {
      const detail = err instanceof Error ? err.message : String(err);
      dialog.showErrorBox(
        "Lumina could not start",
        `${detail}\n\nFor a source checkout, create the Python virtual environment and install the backend dependencies as described in README.md. You can also set LUMINA_PYTHON to the path of an existing Python interpreter.`,
      );
      log.error(detail);
      app.quit();
      return;
    }
    bootWindow();

    if (app.isPackaged && !hasBundledPython()) {
      try {
        const baseUpdated = await ensureBaseRuntime(stopBackend);
        if (baseUpdated) {
          await spawnBackend();
          send(getWindow(), IPC.checkModel);
        }
      } catch (err) {
        log.error(
          `Base runtime update check failed: ${err instanceof Error ? err.message : String(err)}`,
        );
      }
    }
  } else {
    bootWindow();
    try {
      await ensureBaseRuntime();
      if (installerVariant() === "cuda" && !isCudaRuntimeReady()) {
        await ensureCudaRuntime();
      }
      await spawnBackend();
      send(getWindow(), IPC.checkModel);
    } catch (err) {
      const detail = err instanceof Error ? err.message : String(err);
      dialog.showErrorBox("Lumina backend failed", detail);
      app.quit();
      return;
    }
  }

  if (installerVariant() === "cuda" && !isCudaRuntimeReady()) {
    try {
      await ensureCudaRuntime();
      await stopBackend();
      await spawnBackend();
    } catch (err) {
      const detail = err instanceof Error ? err.message : String(err);
      dialog.showErrorBox("Lumina backend failed", detail);
      app.quit();
      return;
    }
    send(getWindow(), IPC.checkModel);
  }
});

let isShuttingDown = false;

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") {
    app.quit();
  }
});

app.on("before-quit", (e) => {
  void stopMcpServer();
  if (!isShuttingDown && isBackendRunning()) {
    e.preventDefault();
    isShuttingDown = true;
    void (async () => {
      try {
        await stopBackend();
        clearExtractedCache();
      } finally {
        app.quit();
      }
    })();
  } else {
    clearExtractedCache();
  }
});

app.on("activate", () => {
  if (BrowserWindow.getAllWindows().length === 0) {
    bootWindow();
  }
});
