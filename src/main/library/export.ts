/** Export — save rendered pages to disk. */
import { dialog } from "electron";
import type { IpcMainInvokeEvent } from "electron";
import fs from "fs";
import path from "path";
import {
  IPC,
  type ExportPayload,
  type ExportResult,
} from "../../shared/bridge";
import { handle, windowFromEvent } from "../core/ipc";
import { log } from "../core/logger";
import { pdfWrite } from "./pdf";
import JSZip from "jszip";

export { handleExport as exportImages };

async function handleExport(
  event: IpcMainInvokeEvent,
  payload: ExportPayload,
): Promise<ExportResult> {
  if (!payload.files.length) return { canceled: false, dir: null, count: 0 };
  if (payload.container === "zip" || payload.container === "cbz") {
    const extension = payload.container;
    const defaultName = `${payload.folderName || "comic"}.${extension}`;
    const res = await dialog.showSaveDialog(windowFromEvent(event)!, {
      title: `Export ${extension.toUpperCase()}`,
      defaultPath: defaultName,
      filters: [{ name: `${extension.toUpperCase()} archive`, extensions: [extension] }],
    });
    if (res.canceled || !res.filePath) return { canceled: true, dir: null, count: 0 };
    const filePath = res.filePath.toLowerCase().endsWith(`.${extension}`)
      ? res.filePath
      : `${res.filePath}.${extension}`;
    const zip = new JSZip();
    const width = Math.max(2, String(payload.files.length).length);
    payload.files.forEach((file, index) => {
      zip.file(`${String(index + 1).padStart(width, "0")}.${payload.imageFormat}`, Buffer.from(file.data));
    });
    fs.writeFileSync(filePath, await zip.generateAsync({ type: "nodebuffer", compression: "DEFLATE" }));
    log.info(`${extension.toUpperCase()} exported: ${filePath} (${payload.files.length} page(s))`);
    return { canceled: false, dir: path.dirname(filePath), count: payload.files.length };
  }
  if (payload.container === "pdf") {
    const res = await dialog.showSaveDialog(windowFromEvent(event)!, {
      title: "Export PDF",
      defaultPath: "export.pdf",
      filters: [{ name: "PDF", extensions: ["pdf"] }],
    });
    if (res.canceled || !res.filePath)
      return { canceled: true, dir: null, count: 0 };
    let filePath = res.filePath;
    if (!filePath.toLowerCase().endsWith(".pdf")) filePath += ".pdf";
    fs.writeFileSync(filePath, Buffer.from(await pdfWrite(payload.files)));
    log.info(`PDF exported: ${filePath} (${payload.files.length} page(s))`);
    return {
      canceled: false,
      dir: path.dirname(filePath),
      count: payload.files.length,
    };
  }
  const res = await dialog.showOpenDialog(windowFromEvent(event)!, {
    title: "Export Images",
    properties: ["openDirectory", "createDirectory"],
  });
  if (res.canceled || !res.filePaths[0])
    return { canceled: true, dir: null, count: 0 };
  const folderName = (payload.folderName || "")
    // eslint-disable-next-line no-control-regex
    .replace(/[<>:"/\\|?*\x00-\x1f]/g, " ")
    .replace(/[. ]+$/g, "")
    .trim();

  const parentDir = res.filePaths[0];
  let dir = parentDir;
  if (folderName && folderName !== "." && folderName !== "..") {
    dir = path.join(parentDir, folderName);
    for (let suffix = 2; fs.existsSync(dir); suffix++) {
      dir = path.join(parentDir, `${folderName} (${suffix})`);
    }
    fs.mkdirSync(dir);
  }
  const ext =
    payload.imageFormat === "jpg"
      ? ".jpg"
      : payload.imageFormat === "webp"
        ? ".webp"
        : ".png";
  let written = 0;
  const usedNames = new Set<string>();
  const multiPage = payload.files.length > 1;
  const width = Math.max(2, String(payload.files.length).length);
  for (const [index, f] of payload.files.entries()) {
    const rawBase = path.basename(f.fileName, path.extname(f.fileName));
    const base =
      rawBase
        // eslint-disable-next-line no-control-regex
        .replace(/[<>:"/\\|?*\x00-\x1f]/g, " ")
        .replace(/[. ]+$/g, "")
        .trim() || "page";
    const outputBase = multiPage
      ? String(index + 1).padStart(width, "0")
      : base;
    let outputName = outputBase + ext;
    for (let suffix = 2; usedNames.has(outputName.toLowerCase()); suffix++) {
      outputName = `${outputBase} (${suffix})${ext}`;
    }
    usedNames.add(outputName.toLowerCase());
    fs.writeFileSync(path.join(dir, outputName), Buffer.from(f.data));
    written++;
  }
  log.info(`Export done: ${dir} (${written} file(s), ${payload.container === "none" ? payload.imageFormat : payload.container})`);
  return { canceled: false, dir, count: written };
}

async function handleExportOcrText(
  event: IpcMainInvokeEvent,
  content: string,
): Promise<{ canceled: boolean; filePath?: string }> {
  const res = await dialog.showSaveDialog(windowFromEvent(event)!, {
    title: "Export OCR Text",
    defaultPath: "ocr.txt",
    filters: [{ name: "Text File", extensions: ["txt"] }],
  });
  if (res.canceled || !res.filePath) return { canceled: true };
  fs.writeFileSync(res.filePath, content, "utf-8");
  log.info(`OCR text exported: ${res.filePath}`);
  return { canceled: false, filePath: res.filePath };
}

export function registerExportHandlers(): void {
  handle(IPC.exportImages, handleExport);
  handle(IPC.exportOcrText, handleExportOcrText);
}
