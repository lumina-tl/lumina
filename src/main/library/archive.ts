import { readFile, writeFile, mkdir } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { randomUUID } from "node:crypto";
import JSZip from "jszip";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);

const IMAGE_EXTENSIONS = ["png", "jpg", "jpeg", "webp", "bmp"];

function normalizeArchivePath(name: string): string {
  return name.replace(/\\/g, "/");
}

function archiveBaseName(name: string): string {
  return path.posix.basename(normalizeArchivePath(name));
}

function isMacOsMetadata(name: string): boolean {
  const segments = normalizeArchivePath(name).split("/").filter(Boolean);
  if (segments.includes("__MACOSX")) return true;
  const base = segments[segments.length - 1] ?? "";
  return base.startsWith("._");
}

function isImageFile(name: string): boolean {
  if (isMacOsMetadata(name)) return false;
  return IMAGE_EXTENSIONS.includes(
    path.posix.extname(archiveBaseName(name)).slice(1).toLowerCase(),
  );
}

export async function extractArchive(archivePath: string): Promise<string[]> {
  const extension = path.extname(archivePath).toLowerCase();
  const outputDir = path.join(os.tmpdir(), "lumina", "imports", randomUUID());
  const images: Array<{ name: string; data: Uint8Array }> = [];

  if (extension === ".zip" || extension === ".cbz") {
    const zip = await JSZip.loadAsync(await readFile(archivePath));
    const entries = Object.values(zip.files)
      .filter((entry) => !entry.dir && isImageFile(entry.name))
      .sort((a, b) =>
        normalizeArchivePath(a.name).localeCompare(
          normalizeArchivePath(b.name),
          undefined,
          { numeric: true, sensitivity: "base" },
        ),
      );
    for (const entry of entries) {
      images.push({ name: archiveBaseName(entry.name), data: await entry.async("uint8array") });
    }
  } else if (extension === ".rar") {
    const data = await readFile(archivePath);
    const { createExtractorFromData } = require("node-unrar-js") as typeof import("node-unrar-js");
    const extractor = await createExtractorFromData({
      data: data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength) as ArrayBuffer,
    });
    const entries = [...extractor.getFileList().fileHeaders]
      .filter((entry) => !entry.flags.directory && isImageFile(entry.name))
      .sort((a, b) =>
        normalizeArchivePath(a.name).localeCompare(
          normalizeArchivePath(b.name),
          undefined,
          { numeric: true, sensitivity: "base" },
        ),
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
      if (content) images.push({ name: archiveBaseName(entry.name), data: content });
    }
  } else {
    throw new Error("Unsupported archive format.");
  }

  if (!images.length) throw new Error("No supported image files found in the archive.");
  await mkdir(outputDir, { recursive: true });
  const paths: string[] = [];
  for (const [index, image] of images.entries()) {
    const output = path.join(outputDir, `${String(index + 1).padStart(5, "0")}-${archiveBaseName(image.name)}`);
    await writeFile(output, image.data);
    paths.push(output);
  }
  return paths;
}
