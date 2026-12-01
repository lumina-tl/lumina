/** App window — create, focus, close guard, open path. */
import { app, BrowserWindow, shell } from "electron";
import fs from "fs";
import path from "path";
import { IPC } from "../../shared/bridge";
import { handle, send } from "./ipc";
import { MAIN_DIR, PROJECT_ROOT } from "./paths";

let win: BrowserWindow | null = null;
let allowClose = false;
let pendingOpenPath: string | null = null;

export function getWindow(): BrowserWindow | null {
  return win;
}

export function getPendingOpenPath(): string | null {
  return pendingOpenPath;
}

export function setPendingOpenPath(p: string | null): void {
  pendingOpenPath = p;
}

export function findLumiPath(args: string[]): string | null {
  for (const a of args) {
    if (!a || a.startsWith("-")) continue;
    if (a.startsWith("--") && a.includes("=")) continue;
    if (a.trim().toLowerCase().endsWith(".lmi")) return a;
  }
  return null;
}

/** Resolve Linux window icon path if present. */
function resolveLinuxIcon(): string | undefined {
  if (process.platform !== "linux") return undefined;
  const candidates = [
    path.join(process.resourcesPath, "icon.png"),
    path.join(PROJECT_ROOT, "assets", "icon.png"),
  ];
  return candidates.find((p) => fs.existsSync(p));
}

export function createWindow(): BrowserWindow {
  const useNativeFrame =
    process.platform === "linux" && process.env.LUMINA_NATIVE_FRAME === "1";
  const icon = resolveLinuxIcon();
  win = new BrowserWindow({
    width: 1400,
    height: 900,
    minWidth: 1024,
    minHeight: 700,
    backgroundColor: "#0e0e10",
    title: "Lumina",
    ...(icon ? { icon } : {}),
    ...(useNativeFrame
      ? {}
      : {
          titleBarStyle: "hidden",
          titleBarOverlay: {
            color: "#1e1e1e",
            symbolColor: "#969696",
            height: 32,
          },
        }),
    webPreferences: {
      nodeIntegration: false,
      contextIsolation: true,
      preload: path.join(MAIN_DIR, "../preload/preload.cjs"),
    },
  });
  win.loadFile(path.join(MAIN_DIR, "../renderer/index.html"));

  // In `npm run dev` watch mode, hot-swap CSS or reload renderer on asset rebuilds.
  let rendererWatcher: fs.FSWatcher | null = null;
  if (!app.isPackaged && process.env.LUMINA_DEV_WATCH === "1") {
    const rendererDir = path.join(MAIN_DIR, "../renderer");
    const indexHtml = path.join(rendererDir, "index.html");
    const changed = new Set<string>();
    let timer: NodeJS.Timeout | null = null;
    const flushReload = (): void => {
      timer = null;
      if (!win || win.isDestroyed()) {
        changed.clear();
        return;
      }
      if (win.webContents.isLoading()) {
        timer = setTimeout(flushReload, 150);
        return;
      }
      const files = [...changed];
      changed.clear();
      const cssOnly =
        files.length > 0 && files.every((f) => f.endsWith(".css"));
      if (cssOnly) {
        void win.webContents.executeJavaScript(`(() => {
          const ts = Date.now();
          for (const el of document.querySelectorAll('link[rel="stylesheet"]')) {
            const href = el.getAttribute("href");
            if (!href) continue;
            const base = href.split("?")[0];
            if (base.endsWith(".css")) el.setAttribute("href", base + "?t=" + ts);
          }
        })()`);
      } else {
        win.webContents.reloadIgnoringCache();
      }
    };
    win.webContents.on("did-fail-load", (_e, errorCode) => {
      if (errorCode === -3 || !win || win.isDestroyed()) return; // -3 = ERR_ABORTED
      setTimeout(() => {
        if (win && !win.isDestroyed()) void win.loadFile(indexHtml);
      }, 150);
    });
    try {
      rendererWatcher = fs.watch(
        rendererDir,
        { recursive: true },
        (_event, filename) => {
          if (filename) changed.add(filename.replace(/\\/g, "/"));
          if (timer) clearTimeout(timer);
          timer = setTimeout(flushReload, 150);
        },
      );
    } catch {
      /* ignore watch errors in dev */
    }
  }

  win.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith("https://") || url.startsWith("http://"))
      void shell.openExternal(url);
    return { action: "deny" };
  });
  win.on("close", (e) => {
    if (allowClose) return;
    const wc = win?.webContents;
    if (!wc || wc.isLoading()) return;
    e.preventDefault();
    wc.send(IPC.requestCloseCheck);
  });
  win.on("closed", () => {
    rendererWatcher?.close();
    rendererWatcher = null;
    win = null;
    allowClose = false;
  });
  handle(IPC.pendingOpenPath, () => pendingOpenPath);
  handle(IPC.confirmClose, (_e, ok: boolean) => {
    allowClose = !!ok;
    if (allowClose && win) win.close();
  });
  return win;
}

export function focusWindow(openPath?: string | null): void {
  if (!win) {
    if (openPath) pendingOpenPath = openPath;
    return;
  }
  if (win.isMinimized()) win.restore();
  win.focus();
  if (openPath) send(win, IPC.openProjectRequest, openPath);
}
