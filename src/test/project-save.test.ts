import { afterEach, describe, expect, it, vi } from "vitest";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { IPC, type OpenProjectResult, type ProjectSavePayload, type ProjectSaveResult } from "../shared/bridge";

const { handlers, cacheHolder } = vi.hoisted(() => ({
  handlers: new Map<string, (...args: unknown[]) => Promise<unknown>>(),
  cacheHolder: { dir: "" },
}));

vi.mock("electron", () => ({
  dialog: {
    showSaveDialog: vi.fn(),
    showOpenDialog: vi.fn(),
    showMessageBox: vi.fn(),
  },
}));
vi.mock("../main/backend/cache", async () => {
  const nodeOs = await import("node:os");
  const nodePath = await import("node:path");
  cacheHolder.dir = nodePath.join(
    nodeOs.default.tmpdir(),
    `lumina-proj-cache-${Date.now()}-${Math.random().toString(36).slice(2)}`,
  );
  return { CACHE_DIR: cacheHolder.dir };
});
vi.mock("../main/core/ipc", () => ({
  handle: (channel: string, fn: (...args: unknown[]) => Promise<unknown>) => {
    handlers.set(channel, fn);
  },
  windowFromEvent: () => ({}),
}));
vi.mock("../main/core/logger", () => ({ log: { info: vi.fn(), warn: vi.fn() } }));
vi.mock("../main/library/recents", () => ({
  recordRecent: vi.fn(),
  saveProjectThumb: vi.fn(),
}));

const { registerProjectHandlers } = await import("../main/library/project");
const { withProjectExtension } = await import("../renderer/lib/project/dirty");
registerProjectHandlers();

const tempDirs: string[] = [];

afterEach(async () => {
  vi.clearAllMocks();
  await Promise.all(tempDirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })));
  if (cacheHolder.dir) await rm(cacheHolder.dir, { recursive: true, force: true });
});

describe("project save and open (.lmi)", () => {
  it("preserves pipeline and clean-only completion flags across save and open", async () => {
    const dir = await mkdtemp(path.join(os.tmpdir(), "lumina-proj-test-"));
    tempDirs.push(dir);
    const pageImg = path.join(dir, "01.png");
    const lmiPath = path.join(dir, "chapter.lmi");
    await writeFile(pageImg, Buffer.from([137, 80, 78, 71]));

    const payload: ProjectSavePayload = {
      savePath: lmiPath,
      project: {
        activePageIdx: 0,
        settings: null,
        pages: [
          {
            fileName: "01.png",
            filePath: pageImg,
            naturalWidth: 800,
            naturalHeight: 1200,
            crop: { x: 10, y: 20, w: 300, h: 400 },
            textDetections: [{ id: "one", visible: false }, { id: "two" }],
            showDetBoxes: false,
            layers: [
              { id: "legacy", type: "text-dialogue", autoFit: true, layoutLines: ["one", "two"] },
              { id: "edited", type: "text-dialogue", autoFit: false, wrapMode: "bubble", wrapWidth: 136.32 },
            ],
            inpaintMasks: [{ id: "mask", bbox: { x: 1, y: 2, w: 3, h: 4 }, sourceBox: { x: 1, y: 2, w: 3, h: 4 }, detectionIds: ["one", "two"], imagePath: pageImg, visible: true, opacity: 1 }],
            _pipelineDetectionDone: true,
            _pipelineOcrDone: true,
            _pipelineTranslationDone: false,
            _pipelineInpaintDone: true,
            _cleanOnlyProcessed: true,
            _cleanOnlyDetectionDone: true,
            cleanupMask: null,
            backgroundVisible: true,
          },
        ],
      },
    };

    const saveHandler = handlers.get(IPC.saveProject)!;
    const openHandler = handlers.get(IPC.openProject)!;

    const saved = (await saveHandler({}, payload)) as ProjectSaveResult;
    expect(saved).toEqual({ path: lmiPath, canceled: false });

    const opened = (await openHandler({}, lmiPath)) as OpenProjectResult;
    expect(opened.pages).toHaveLength(1);
    expect(opened.pages[0]).toMatchObject({
      crop: { x: 10, y: 20, w: 300, h: 400 },
      showDetBoxes: false,
      textDetections: [{ id: "one", visible: false }, { id: "two" }],
      inpaintMasks: [{ id: "mask", detectionIds: ["one", "two"] }],
      layers: [
        { id: "legacy", type: "text-dialogue", autoFit: true, layoutLines: ["one", "two"] },
        { id: "edited", type: "text-dialogue", autoFit: false, wrapMode: "bubble", wrapWidth: 136.32 },
      ],
      _pipelineDetectionDone: true,
      _pipelineOcrDone: true,
      _pipelineTranslationDone: false,
      _pipelineInpaintDone: true,
      _cleanOnlyProcessed: true,
      _cleanOnlyDetectionDone: true,
    });
  });

  it("preserves cleared and absent crops on save and open", async () => {
    const dir = await mkdtemp(path.join(os.tmpdir(), "lumina-proj-test-"));
    tempDirs.push(dir);
    const pageImg = path.join(dir, "page.png");
    const lmiPath = path.join(dir, "chapter.lmi");
    await writeFile(pageImg, Buffer.from([137, 80, 78, 71]));
    const page = {
      fileName: "page.png", filePath: pageImg, naturalWidth: 100, naturalHeight: 100,
      textDetections: [], showDetBoxes: true, layers: [], inpaintMasks: [],
      cleanupMask: null, backgroundVisible: true,
    };
    const payload: ProjectSavePayload = {
      savePath: lmiPath,
      project: { activePageIdx: 0, settings: null, pages: [page, { ...page, crop: null }] },
    };
    await handlers.get(IPC.saveProject)!({}, payload);
    const opened = (await handlers.get(IPC.openProject)!({}, lmiPath)) as OpenProjectResult;
    expect(opened.pages.map((p) => p.crop)).toEqual([null, null]);
  });

  it("preserves dotted filenames when appending or swapping .lmi and .psd extensions", () => {
    expect(withProjectExtension("/chapters/Chapter 1.5", "lmi")).toBe("/chapters/Chapter 1.5.lmi");
    expect(withProjectExtension("/chapters/Vol. 1", "psd")).toBe("/chapters/Vol. 1.psd");
    expect(withProjectExtension("/chapters/manga.ch01", "lmi")).toBe("/chapters/manga.ch01.lmi");
    expect(withProjectExtension("/chapters/Chapter 1.5.lmi", "psd")).toBe("/chapters/Chapter 1.5.psd");
    expect(withProjectExtension("/chapters/Chapter 1.5.LMI", "lmi")).toBe("/chapters/Chapter 1.5.lmi");
    expect(withProjectExtension("/chapters/Chapter 1.5.PSD", "lmi")).toBe("/chapters/Chapter 1.5.lmi");
  });
});
