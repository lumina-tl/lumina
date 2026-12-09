/** Imports — image picker + recents. */
import { BrowserWindow, dialog } from "electron";
import { readFile, readdir, writeFile, mkdir } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { randomUUID } from "node:crypto";
import JSZip from "jszip";
import { createExtractorFromData } from "node-unrar-js";
import { IPC } from "../../shared/bridge";
import { handle } from "../core/ipc";
import { recordRecent } from "./recents";

const IMAGE_EXTENSIONS = ["png", "jpg", "jpeg", "webp", "bmp"];
const IMAGE_FILTERS = [{ name: "Images", extensions: IMAGE_EXTENSIONS }];
const PAGE_IMPORT_FILTERS = [
  { name: "Images and comic archives", extensions: [...IMAGE_EXTENSIONS, "zip", "cbz", "rar"] },
];

async function listImages(folder: string): Promise<string[]> {
  const folders = [folder];
  const files: string[] = [];
  while (folders.length > 0) {
    const current = folders.pop() as string;
    const entries = await readdir(current, { withFileTypes: true });
    for (const entry of entries) {
      const entryPath = path.join(current, entry.name);
      if (entry.isDirectory()) {
        folders.push(entryPath);
      } else if (
        entry.isFile() &&
        IMAGE_EXTENSIONS.includes(
          path.extname(entry.name).slice(1).toLowerCase(),
        )
      ) {
        files.push(entryPath);
      }
    }
  }
  return files.sort((a, b) =>
    a.localeCompare(b, undefined, { numeric: true, sensitivity: "base" }),
  );
}

function isImageFile(name: string): boolean {
  return IMAGE_EXTENSIONS.includes(path.extname(name).slice(1).toLowerCase());
}

async function extractArchive(archivePath: string): Promise<string[]> {
  const extension = path.extname(archivePath).toLowerCase();
  const outputDir = path.join(os.tmpdir(), "lumina", "imports", randomUUID());
  const images: Array<{ name: string; data: Uint8Array }> = [];

  if (extension === ".zip" || extension === ".cbz") {
    const zip = await JSZip.loadAsync(await readFile(archivePath));
    const entries = Object.values(zip.files)
      .filter((entry) => !entry.dir && isImageFile(entry.name))
      .sort((a, b) =>
        a.name.localeCompare(b.name, undefined, {
          numeric: true,
          sensitivity: "base",
        }),
      );
    for (const entry of entries) {
      images.push({
        name: path.basename(entry.name),
        data: await entry.async("uint8array"),
      });
    }
  } else {
    const data = await readFile(archivePath);
    const extractor = await createExtractorFromData({
      data: data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength) as ArrayBuffer,
    });
    const entries = [...extractor.getFileList().fileHeaders]
      .filter((entry) => !entry.flags.directory && isImageFile(entry.name))
      .sort((a, b) =>
        a.name.localeCompare(b.name, undefined, {
          numeric: true,
          sensitivity: "base",
        }),
      );
    if (entries.some((entry) => entry.flags.encrypted)) {
      throw new Error("Password-protected RAR archives are not supported.");
    }
    const extracted = extractor.extract({ files: entries.map((entry) => entry.name) });
    const extractedByName = new Map(
      [...extracted.files].map((file) => [file.fileHeader.name, file.extraction]),
    );
    for (const entry of entries) {
      const content = extractedByName.get(entry.name);
      if (content) images.push({ name: path.basename(entry.name), data: content });
    }
  }

  if (!images.length) throw new Error("No supported image files found in the archive.");
  await mkdir(outputDir, { recursive: true });
  const paths: string[] = [];
  for (const [index, image] of images.entries()) {
    const output = path.join(
      outputDir,
      `${String(index + 1).padStart(5, "0")}-${path.basename(image.name)}`,
    );
    await writeFile(output, image.data);
    paths.push(output);
  }
  recordRecent("image", archivePath);
  return paths;
}

export function registerImportHandlers(win: BrowserWindow): void {
  handle(IPC.importImage, async () => {
    const result = await dialog.showOpenDialog(win, {
      title: "Import Manga Page",
      filters: IMAGE_FILTERS,
      properties: ["openFile"],
    });
    if (result.canceled || result.filePaths.length === 0) return null;
    const filePath = result.filePaths[0];
    recordRecent("image", filePath);
    return filePath;
  });
  handle(IPC.importImages, async () => {
    const result = await dialog.showOpenDialog(win, {
      title: "Import Manga Pages",
      filters: PAGE_IMPORT_FILTERS,
      properties: ["openFile", "multiSelections"],
    });
    if (result.canceled || result.filePaths.length === 0) return [];
    const paths: string[] = [];
    for (const selected of result.filePaths) {
      if (/\.(zip|cbz|rar)$/i.test(selected)) paths.push(...(await extractArchive(selected)));
      else {
        recordRecent("image", selected);
        paths.push(selected);
      }
    }
    return paths;
  });
  handle(IPC.importImageFolder, async () => {
    const result = await dialog.showOpenDialog(win, {
      title: "Import Manga Folder",
      properties: ["openDirectory"],
    });
    if (result.canceled || result.filePaths.length === 0) return null;
    const folderPath = result.filePaths[0];
    const filePaths = await listImages(folderPath);
    filePaths.forEach((p) => recordRecent("image", p));
    return { filePaths, folderName: path.basename(folderPath) };
  });
}
