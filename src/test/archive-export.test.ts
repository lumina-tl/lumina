import { afterEach, describe, expect, it, vi } from "vitest";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import JSZip from "jszip";
import { extractArchive } from "../main/library/archive";
import type { ExportPayload } from "../shared/types/export";

const tempDirs: string[] = [];
const tempFiles: string[] = [];

vi.mock("electron", () => ({
  dialog: {
    showSaveDialog: vi.fn(),
    showOpenDialog: vi.fn(),
  },
  app: { getPath: () => os.tmpdir() },
}));
vi.mock("../main/library/recents", () => ({ recordRecent: vi.fn() }));
vi.mock("../main/core/ipc", () => ({
  handle: vi.fn(),
  windowFromEvent: () => ({}),
}));
vi.mock("../main/core/logger", () => ({ log: { info: vi.fn() } }));
vi.mock("../main/library/pdf", () => ({ pdfWrite: vi.fn() }));

const { dialog } = await import("electron");
const { exportImages } = await import("../main/library/export");
const { listImages } = await import("../main/library/imports");

async function tempPath(name: string): Promise<string> {
  const dir = await mkdtemp(path.join(os.tmpdir(), "lumina-test-"));
  tempDirs.push(dir);
  return path.join(dir, name);
}

afterEach(async () => {
  vi.clearAllMocks();
  await Promise.all(tempDirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })));
  await Promise.all(tempFiles.splice(0).map((file) => rm(file, { force: true })));
});

describe("comic archive import", () => {
  it.each(["zip", "cbz"] as const)("imports %s images in numeric order", async (extension) => {
    const archivePath = await tempPath(`pages.${extension}`);
    const zip = new JSZip();
    zip.file("10.jpg", "ten");
    zip.file("2.png", "two");
    zip.file("notes.txt", "ignore");
    zip.file("1.webp", "one");
    await writeFile(archivePath, await zip.generateAsync({ type: "nodebuffer" }));

    const paths = await extractArchive(archivePath);

    expect(await Promise.all(paths.map((p) => readFile(p, "utf8")))).toEqual(["one", "two", "ten"]);
    expect(paths.map((p) => path.basename(p))).toEqual([
      "00001-1.webp",
      "00002-2.png",
      "00003-10.jpg",
    ]);
  });

  it("rejects archives without supported images and malformed archives", async () => {
    const emptyPath = await tempPath("empty.zip");
    const empty = new JSZip();
    empty.file("readme.txt", "nothing");
    await writeFile(emptyPath, await empty.generateAsync({ type: "nodebuffer" }));
    await expect(extractArchive(emptyPath)).rejects.toThrow("No supported image");

    const brokenPath = await tempPath("broken.cbz");
    await writeFile(brokenPath, "not a zip");
    await expect(extractArchive(brokenPath)).rejects.toThrow();
  });

  it("rejects unsupported archive extensions", async () => {
    await expect(extractArchive("wrong.7z")).rejects.toThrow("Unsupported archive format");
  });

  it("ignores macOS __MACOSX metadata and AppleDouble files and normalizes Windows paths", async () => {
    const archivePath = await tempPath("macos.cbz");
    const zip = new JSZip();
    zip.file("__MACOSX/._01.png", "appledouble");
    zip.file("__MACOSX/chapter1/02.jpg", "metadata");
    zip.file("chapter1/._03.webp", "appledouble");
    zip.file("chapter1\\01.png", "one");
    zip.file("chapter1/02.jpg", "two");
    await writeFile(archivePath, await zip.generateAsync({ type: "nodebuffer" }));

    const paths = await extractArchive(archivePath);

    expect(await Promise.all(paths.map((p) => readFile(p, "utf8")))).toEqual(["one", "two"]);
    expect(paths.map((p) => path.basename(p))).toEqual([
      "00001-01.png",
      "00002-02.jpg",
    ]);
  });

  it("ignores macOS __MACOSX folders and AppleDouble files during folder import", async () => {
    const rootDir = await tempPath("folder-import");
    await mkdir(path.join(rootDir, "__MACOSX"), { recursive: true });
    await mkdir(path.join(rootDir, "ch1"), { recursive: true });
    await writeFile(path.join(rootDir, "__MACOSX", "._1.png"), "appledouble");
    await writeFile(path.join(rootDir, "ch1", "._2.jpg"), "appledouble");
    await writeFile(path.join(rootDir, "ch1", "10.png"), "ten");
    await writeFile(path.join(rootDir, "ch1", "2.jpg"), "two");

    const paths = await listImages(rootDir);

    expect(paths.map((p) => path.basename(p))).toEqual(["2.jpg", "10.png"]);
  });
});

describe("image export", () => {
  it("uses sanitized original basename for a single PNG page", async () => {
    const parentDir = await tempPath("single-dir");
        await mkdir(parentDir);
    vi.mocked(dialog.showOpenDialog).mockResolvedValue({ canceled: false, filePaths: [parentDir] });
    const payload: ExportPayload = {
      imageFormat: "png",
      container: "none",
      quality: 90,
      folderName: "",
      files: [{ fileName: "page.jpg", data: new Uint8Array([1]) }],
    };

    await exportImages({} as never, payload);

    expect([...await readFile(path.join(parentDir, "page.png"))]).toEqual([1]);
  });

  it.each(["png", "jpg"] as const)("numbers multi-page %s exports in payload order", async (format) => {
    const parentDir = await tempPath(`multi-${format}`);
        await mkdir(parentDir);
    vi.mocked(dialog.showOpenDialog).mockResolvedValue({ canceled: false, filePaths: [parentDir] });
    const payload: ExportPayload = {
      imageFormat: format,
      container: "none",
      quality: 90,
      folderName: "",
      files: [
        { fileName: "source-a.jpg", data: new Uint8Array([1]) },
        { fileName: "source-b.webp", data: new Uint8Array([2]) },
      ],
    };

    await exportImages({} as never, payload);

    const ext = format === "jpg" ? ".jpg" : ".png";
    expect([...await readFile(path.join(parentDir, `01${ext}`))]).toEqual([1]);
    expect([...await readFile(path.join(parentDir, `02${ext}`))]).toEqual([2]);
  });

  it("pads multi-page image numbering to page count width", async () => {
    const parentDir = await tempPath("multi-100");
        await mkdir(parentDir);
    vi.mocked(dialog.showOpenDialog).mockResolvedValue({ canceled: false, filePaths: [parentDir] });
    const payload: ExportPayload = {
      imageFormat: "png",
      container: "none",
      quality: 90,
      folderName: "",
      files: Array.from({ length: 100 }, (_, index) => ({
        fileName: `source-${index}.jpg`,
        data: new Uint8Array([index % 256]),
      })),
    };

    await exportImages({} as never, payload);

    expect(await readFile(path.join(parentDir, "001.png"))).toBeTruthy();
    expect([...await readFile(path.join(parentDir, "100.png"))]).toEqual([99]);
  });
});

describe("ZIP/CBZ export", () => {
  it.each(["zip", "cbz"] as const)("writes ordered PNG pages to a .%s archive", async (format) => {
    const archivePath = await tempPath(`comic.${format}`);
    vi.mocked(dialog.showSaveDialog).mockResolvedValue({ canceled: false, filePath: archivePath });
    const payload: ExportPayload = {
      imageFormat: "png",
      container: format,
      quality: 90,
      folderName: "comic",
      files: [
        { fileName: "source-a.jpg", data: new Uint8Array([1, 2]) },
        { fileName: "source-b.webp", data: new Uint8Array([3, 4]) },
      ],
    };

    const result = await exportImages({} as never, payload);
    const zip = await JSZip.loadAsync(await readFile(archivePath));

    expect(result).toMatchObject({ canceled: false, count: 2, dir: path.dirname(archivePath) });
    expect(Object.keys(zip.files).filter((name) => !zip.files[name].dir)).toEqual(["01.png", "02.png"]);
    expect([...await zip.file("01.png")!.async("uint8array")]).toEqual([1, 2]);
    expect([...await zip.file("02.png")!.async("uint8array")]).toEqual([3, 4]);
  });

  it.each(["jpg", "webp"] as const)("writes %s pages in ZIP and CBZ", async (imageFormat) => {
    for (const container of ["zip", "cbz"] as const) {
      const archivePath = await tempPath(`images-${imageFormat}.${container}`);
      vi.mocked(dialog.showSaveDialog).mockResolvedValue({ canceled: false, filePath: archivePath });
      const payload: ExportPayload = {
        imageFormat,
        container,
        quality: 90,
        folderName: "comic",
        files: [
          { fileName: "a.png", data: new Uint8Array([5]) },
          { fileName: "b.png", data: new Uint8Array([6]) },
        ],
      };
      await exportImages({} as never, payload);
      const zip = await JSZip.loadAsync(await readFile(archivePath));
      expect(Object.keys(zip.files).filter((name) => !zip.files[name].dir)).toEqual([`01.${imageFormat}`, `02.${imageFormat}`]);
      expect([...await zip.file(`01.${imageFormat}`)!.async("uint8array")]).toEqual([5]);
      expect([...await zip.file(`02.${imageFormat}`)!.async("uint8array")]).toEqual([6]);
    }
  });

  it("pads numbering to the page count when exporting over 99 pages", async () => {
    const archivePath = await tempPath("many.cbz");
    vi.mocked(dialog.showSaveDialog).mockResolvedValue({ canceled: false, filePath: archivePath });
    const payload: ExportPayload = {
      imageFormat: "png",
      container: "cbz",
      quality: 90,
      folderName: "many",
      files: Array.from({ length: 100 }, (_, index) => ({
        fileName: `source-${index}.jpg`,
        data: new Uint8Array([index % 256]),
      })),
    };

    await exportImages({} as never, payload);
    const zip = await JSZip.loadAsync(await readFile(archivePath));
    expect(zip.file("001.png")).toBeTruthy();
    expect(zip.file("100.png")).toBeTruthy();
  });

  it("adds the selected extension and reports dialog cancellation", async () => {
    const noExtensionPath = await tempPath("comic");
    vi.mocked(dialog.showSaveDialog).mockResolvedValue({ canceled: false, filePath: noExtensionPath });
    const payload: ExportPayload = {
      imageFormat: "png",
      container: "cbz",
      quality: 90,
      folderName: "comic",
      files: [{ fileName: "page.jpg", data: new Uint8Array([9]) }],
    };
    const result = await exportImages({} as never, payload);
    expect(result.canceled).toBe(false);
    expect(await readFile(`${noExtensionPath}.cbz`)).toBeTruthy();
    tempFiles.push(`${noExtensionPath}.cbz`);

    vi.mocked(dialog.showSaveDialog).mockResolvedValue({ canceled: true, filePath: noExtensionPath });
    await expect(exportImages({} as never, payload)).resolves.toMatchObject({ canceled: true, count: 0 });
  });
});
