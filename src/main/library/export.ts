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

async function handleExport(
  event: IpcMainInvokeEvent,
  payload: ExportPayload,
): Promise<ExportResult> {
  if (!payload.files.length) return { canceled: false, dir: null, count: 0 };
  if (payload.format === "pdf") {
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
    payload.format === "jpg"
      ? ".jpg"
      : payload.format === "webp"
        ? ".webp"
        : ".png";
  let written = 0;
  const usedNames = new Set<string>();
  const groupDirs = new Map<string, string>();
  const usedFolderNames = new Set<string>();
  const legacyDir = dir;
  for (const f of payload.files) {
    const groupKey = f.sourceFolderPath || f.sourceFolderName;
    let outputDir = legacyDir;
    if (groupKey) {
      outputDir = groupDirs.get(groupKey) || "";
      if (!outputDir) {
        const safeFolder = (f.sourceFolderName || "Imported")
          .replace(/[<>:"/\\|?*\x00-\x1f]/g, " ")
          .replace(/[. ]+$/g, "")
          .trim() || "Imported";
        let outputFolder = safeFolder;
        for (
          let suffix = 2;
          usedFolderNames.has(outputFolder.toLowerCase()) ||
          fs.existsSync(path.join(parentDir, outputFolder));
          suffix++
        ) {
          outputFolder = `${safeFolder} (${suffix})`;
        }
        usedFolderNames.add(outputFolder.toLowerCase());
        outputDir = path.join(parentDir, outputFolder);
        fs.mkdirSync(outputDir);
        groupDirs.set(groupKey, outputDir);
      }
    }

    const relativeParts = (f.sourceRelativePath || f.fileName)
      .replace(/\\/g, "/")
      .split("/")
      .filter((part) => part && part !== "." && part !== "..");
    const rawBase = path.basename(relativeParts.pop() || f.fileName, path.extname(f.fileName));
    const base =
      rawBase
        .replace(/[<>:"/\\|?*\x00-\x1f]/g, " ")
        .replace(/[. ]+$/g, "")
        .trim() || "page";
    const safeDirs = relativeParts.map(
      (part) =>
        part
          .replace(/[<>:"/\\|?*\x00-\x1f]/g, " ")
          .replace(/[. ]+$/g, "")
          .trim() || "folder",
    );
    const targetDir = path.join(outputDir, ...safeDirs);
    const relativeTarget = path.relative(outputDir, targetDir);
    if (relativeTarget.startsWith("..") || path.isAbsolute(relativeTarget)) {
      throw new Error("Unsafe export path");
    }
    fs.mkdirSync(targetDir, { recursive: true });
    const fileKey = path.join(targetDir, base + ext).toLowerCase();
    let outputName = base + ext;
    for (let suffix = 2; usedNames.has(path.join(targetDir, outputName).toLowerCase()); suffix++) {
      outputName = `${base} (${suffix})${ext}`;
    }
    usedNames.add(fileKey);
    usedNames.add(path.join(targetDir, outputName).toLowerCase());
    fs.writeFileSync(path.join(targetDir, outputName), Buffer.from(f.data));
    written++;
  }
  log.info(`Export done: ${dir} (${written} file(s), ${payload.format})`);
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
