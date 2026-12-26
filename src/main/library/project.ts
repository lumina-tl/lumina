/** Project — save/open .lmi archives. */
import { dialog } from "electron";
import type { IpcMainInvokeEvent } from "electron";
import fs from "fs";
import path from "path";
import {
  IPC,
  type DiscardChoice,
  type OpenProjectResult,
  type ProjectPageData,
  type ProjectSavePayload,
  type ProjectSaveResult,
  type ShowSaveDialogOptions,
  type ShowSaveDialogResult,
  type ChoosePsdFolderOptions,
  type WritePsdFilePayload,
} from "../../shared/bridge";
import { CACHE_DIR } from "../backend/cache";
import { handle, windowFromEvent } from "../core/ipc";
import { log } from "../core/logger";
import { recordRecent, saveProjectThumb } from "./recents";
import { zipRead, zipWrite } from "./zip";
import { cloneAgentStatus } from "../../shared/agent-status";

function ext(name: string): string {
  const e = path.extname(name);
  return e && e.length <= 5 ? e : ".png";
}

async function handleSave(
  event: IpcMainInvokeEvent,
  payload: ProjectSavePayload,
): Promise<ProjectSaveResult> {
  let savePath = payload.savePath;
  if (!savePath) {
    const res = await dialog.showSaveDialog(windowFromEvent(event)!, {
      title: "Save Project",
      defaultPath: "project.lmi",
      filters: [{ name: "Lumina Project", extensions: ["lmi"] }],
    });
    if (res.canceled || !res.filePath) return { path: null, canceled: true };
    savePath = res.filePath;
  }
  if (!savePath.toLowerCase().endsWith(".lmi")) savePath += ".lmi";

  const pages = payload.project.pages;
  const layerImageEntries = new Map<string, Buffer>();
  const zipPages = pages.map((p, i) => {
    const imageEntry = `pages/${String(i).padStart(3, "0")}${ext(p.fileName)}`;
    const layers = p.layers.map((rawLayer) => {
      const layer = rawLayer as { type?: string; id?: string; imagePath?: string; imageDataUrl?: string };
      if (layer.type !== "image") return rawLayer;
      const entry = `layers/${String(i).padStart(3, "0")}-${encodeURIComponent(layer.id || "image")}.png`;
      try {
        if (layer.imageDataUrl?.startsWith("data:image/")) {
          layerImageEntries.set(entry, Buffer.from(layer.imageDataUrl.split(",")[1], "base64"));
        } else if (layer.imagePath) {
          layerImageEntries.set(entry, fs.readFileSync(layer.imagePath));
        } else throw new Error("Missing image source");
      } catch {
        log.warn(`Skipping missing image layer: ${layer.imagePath || layer.id}`);
      }
      const savedLayer = { ...layer };
      delete savedLayer.imageDataUrl;
      return { ...savedLayer, imagePath: entry, imageMissing: !layerImageEntries.has(entry) };
    });
    return {
      fileName: p.fileName,
      sourceFolderName: p.sourceFolderName,
      naturalWidth: p.naturalWidth,
      naturalHeight: p.naturalHeight,
      textDetections: p.textDetections,
      showDetBoxes: p.showDetBoxes,
      layers,
      agent: cloneAgentStatus(p.agent),
      _pipelineDetectionDone: p._pipelineDetectionDone,
      _pipelineOcrDone: p._pipelineOcrDone,
      _pipelineTranslationDone: p._pipelineTranslationDone,
      _pipelineInpaintDone: p._pipelineInpaintDone,
      _cleanOnlyProcessed: p._cleanOnlyProcessed,
      _cleanOnlyDetectionDone: p._cleanOnlyDetectionDone,
      backgroundVisible: p.backgroundVisible,
      _zoomLevel: p._zoomLevel,
      _panX: p._panX,
      _panY: p._panY,
      imageEntry,
      inpaintMasks: p.inpaintMasks.map((m, j) => ({
        id: m.id,
        bbox: m.bbox,
        sourceBox: m.sourceBox,
        sourceType: m.sourceType,
        kind: m.kind,
        prompt: m.prompt,
        selectionShapes: m.selectionShapes,
        visible: m.visible,
        opacity: m.opacity,
        imageEntry: `patches/${String(i).padStart(3, "0")}-${String(j).padStart(3, "0")}.png`,
        ownerId: m.ownerId,
      })),
      cleanupMask: p.cleanupMask
        ? {
            id: p.cleanupMask.id,
            visible: p.cleanupMask.visible,
            opacity: p.cleanupMask.opacity,
            imageEntry: p.cleanupMask.imagePath
              ? `cleanup/${String(i).padStart(3, "0")}.png`
              : null,
          }
        : null,
    };
  });

  const entries: { name: string; data: Buffer }[] = [
    {
      name: "project.json",
      data: Buffer.from(
        JSON.stringify(
          {
            version: 1,
            activePageIdx: payload.project.activePageIdx,
            settings: payload.project.settings,
            pages: zipPages,
          },
          null,
          2,
        ),
        "utf-8",
      ),
    },
  ];
  pages.forEach((p, i) => {
    try {
      entries.push({
        name: `pages/${String(i).padStart(3, "0")}${ext(p.fileName)}`,
        data: fs.readFileSync(p.filePath),
      });
    } catch {
      log.warn(`Skipping missing source image: ${p.filePath}`);
    }
    p.inpaintMasks.forEach((m, j) => {
      try {
        entries.push({
          name: `patches/${String(i).padStart(3, "0")}-${String(j).padStart(3, "0")}.png`,
          data: fs.readFileSync(m.imagePath),
        });
      } catch {
        log.warn(`Skipping missing patch: ${m.imagePath}`);
      }
    });
    if (p.cleanupMask?.imagePath) {
      try {
        entries.push({
          name: `cleanup/${String(i).padStart(3, "0")}.png`,
          data: fs.readFileSync(p.cleanupMask.imagePath),
        });
      } catch {
        log.warn(`Skipping missing cleanup PNG: ${p.cleanupMask.imagePath}`);
      }
    }
  });
  for (const [name, data] of layerImageEntries) entries.push({ name, data });

  const thumbBuf = payload.thumbnail ? Buffer.from(payload.thumbnail) : null;
  if (thumbBuf && thumbBuf.length > 0) {
    entries.push({ name: "thumbnail.jpg", data: thumbBuf });
  }

  fs.writeFileSync(savePath, zipWrite(entries));
  log.info(
    `Project saved: ${savePath} (${pages.length} page(s), ${entries.length} file(s))`,
  );
  const thumbPath =
    thumbBuf && thumbBuf.length > 0
      ? saveProjectThumb(savePath, thumbBuf)
      : undefined;
  recordRecent("project", savePath, thumbPath);
  return { path: savePath, canceled: false };
}

async function handleOpen(
  event: IpcMainInvokeEvent,
  explicitPath?: string,
): Promise<OpenProjectResult | null> {
  let zipPath = explicitPath;
  if (!zipPath) {
    const res = await dialog.showOpenDialog(windowFromEvent(event)!, {
      title: "Open Project",
      properties: ["openFile"],
      filters: [{ name: "Lumina Project", extensions: ["lmi"] }],
    });
    if (res.canceled || !res.filePaths[0]) return null;
    zipPath = res.filePaths[0];
  }

  const entries = zipRead(fs.readFileSync(zipPath));
  const raw = entries.get("project.json");
  if (!raw) throw new Error("Invalid project file: missing project.json");
  const proj = JSON.parse(raw.toString("utf-8")) as {
    version: number;
    activePageIdx: number | null;
    settings: OpenProjectResult["settings"];
    pages: Array<{
      imageEntry: string;
      inpaintMasks: Array<{
        id: string;
        bbox: ProjectPageData["inpaintMasks"][number]["bbox"];
        sourceBox?: ProjectPageData["inpaintMasks"][number]["sourceBox"];
        sourceType?: string;
        kind?: ProjectPageData["inpaintMasks"][number]["kind"];
        prompt?: string;
        ownerId?: string;
        selectionShapes?: ProjectPageData["inpaintMasks"][number]["selectionShapes"];
        visible: boolean;
        opacity: number;
        imageEntry: string;
      }>;
      cleanupMask?: {
        id: string;
        visible: boolean;
        opacity: number;
        imageEntry?: string | null;
      } | null;
    } & Omit<ProjectPageData, "filePath" | "inpaintMasks" | "cleanupMask">>;
  };
  if (proj.version !== 1)
    throw new Error(`Unsupported project version: ${proj.version}`);

  const extractDir = path.join(CACHE_DIR, `open-${Date.now()}`);
  fs.mkdirSync(path.join(extractDir, "pages"), { recursive: true });
  fs.mkdirSync(path.join(extractDir, "patches"), { recursive: true });
  fs.mkdirSync(path.join(extractDir, "cleanup"), { recursive: true });
  fs.mkdirSync(path.join(extractDir, "layers"), { recursive: true });
  for (const [name, data] of entries) {
    if (name === "project.json" || name === "thumbnail.jpg") continue;
    const dest = path.join(extractDir, name);
    const rel = path.relative(extractDir, dest);
    if (rel.startsWith("..") || path.isAbsolute(rel)) {
      throw new Error(`Unsafe entry name in project file: ${name}`);
    }
    fs.writeFileSync(dest, data);
  }

  const pages: ProjectPageData[] = proj.pages.map((p) => {
    const { imageEntry, inpaintMasks, cleanupMask, ...rest } = p;
    return {
      ...rest,
      agent: cloneAgentStatus(rest.agent),
      filePath: path.join(extractDir, imageEntry as string),
      layers: (rest.layers as Array<Record<string, unknown>>).map((layer) => {
        if (layer.type !== "image") return layer;
        const imageEntry = typeof layer.imagePath === "string" ? layer.imagePath : "";
        const imagePath = imageEntry.startsWith("layers/")
          ? path.join(extractDir, imageEntry)
          : String(layer.imagePath || "");
        return { ...layer, imagePath, imageMissing: !fs.existsSync(imagePath) };
      }),
      inpaintMasks: (inpaintMasks || []).map((m) => ({
        id: m.id,
        ownerId: m.ownerId,
        bbox: m.bbox,
        sourceBox: m.sourceBox,
        sourceType: m.sourceType,
        kind: m.kind,
        prompt: m.prompt,
        selectionShapes: m.selectionShapes,
        visible: m.visible,
        opacity: m.opacity,
        imagePath: path.join(extractDir, m.imageEntry as string),
      })),
      cleanupMask: cleanupMask
        ? {
            id: cleanupMask.id,
            visible: cleanupMask.visible,
            opacity: cleanupMask.opacity,
            imagePath: cleanupMask.imageEntry
              ? path.join(extractDir, cleanupMask.imageEntry as string)
              : null,
          }
        : null,
    };
  });

  const thumbEntry = entries.get("thumbnail.jpg");
  const thumbPath =
    thumbEntry && thumbEntry.length > 0
      ? saveProjectThumb(zipPath, thumbEntry)
      : undefined;

  log.info(`Project opened: ${zipPath} (${pages.length} page(s))`);
  recordRecent("project", zipPath, thumbPath);
  return {
    projectPath: zipPath,
    activePageIdx: proj.activePageIdx,
    settings: proj.settings,
    pages,
  };
}

async function handleConfirmDiscard(
  event: IpcMainInvokeEvent,
  message: string,
): Promise<DiscardChoice> {
  const res = await dialog.showMessageBox(windowFromEvent(event)!, {
    type: "warning",
    buttons: ["Save", "Don't Save", "Cancel"],
    defaultId: 0,
    cancelId: 2,
    noLink: true,
    message: "Unsaved changes",
    detail: message,
  });
  return res.response === 0
    ? "save"
    : res.response === 1
      ? "discard"
      : "cancel";
}

async function handleShowSaveDialog(
  event: IpcMainInvokeEvent,
  opts?: ShowSaveDialogOptions,
): Promise<ShowSaveDialogResult> {
  const res = await dialog.showSaveDialog(windowFromEvent(event)!, {
    title: "Save As",
    defaultPath: opts?.defaultPath || "project.lmi",
    filters:
      opts?.format === "psd"
        ? [{ name: "Photoshop Document", extensions: ["psd"] }]
        : [{ name: "Lumina Project", extensions: ["lmi"] }],
  });
  if (res.canceled || !res.filePath) return { canceled: true };
  return { canceled: false, filePath: res.filePath };
}

async function handleWritePsdFile(
  _event: IpcMainInvokeEvent,
  payload: WritePsdFilePayload,
): Promise<void> {
  const dir = path.dirname(payload.filePath);
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(payload.filePath, Buffer.from(payload.data));
  log.info(`PSD saved: ${payload.filePath}`);
}

async function handleChoosePsdFolder(
  event: IpcMainInvokeEvent,
  opts?: ChoosePsdFolderOptions,
): Promise<string | null> {
  const res = await dialog.showOpenDialog(windowFromEvent(event)!, {
    title: opts?.title || "Choose folder for separate PSD pages",
    defaultPath: opts?.defaultPath,
    properties: ["openDirectory", "createDirectory"],
  });
  return res.canceled ? null : res.filePaths[0] || null;
}

export function registerProjectHandlers(): void {
  handle(IPC.saveProject, handleSave);
  handle(IPC.openProject, handleOpen);
  handle(IPC.confirmDiscard, handleConfirmDiscard);
  handle(IPC.showSaveDialog, handleShowSaveDialog);
  handle(IPC.choosePsdFolder, handleChoosePsdFolder);
  handle(IPC.writePsdFile, handleWritePsdFile);
}

export function isLumiFileArg(arg: string): boolean {
  return !!arg && arg.trim().toLowerCase().endsWith(".lmi");
}
