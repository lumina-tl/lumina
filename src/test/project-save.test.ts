import { afterEach, describe, expect, it, vi } from "vitest";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { IPC, type OpenProjectResult, type ProjectSavePayload, type ProjectSaveResult } from "../shared/bridge";
import { cloneAgentStatus } from "../shared/agent-status";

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
  it("preserves renderer agent status and notes when cloning page data", () => {
    const agent = { status: "failed" as const, notes: [{ regionId: "r2", message: "Review source" }] };
    const copied = cloneAgentStatus(agent);
    expect(copied).toEqual(agent);
    expect(copied).not.toBe(agent);
    expect(copied?.notes[0]).not.toBe(agent.notes[0]);
  });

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
            textDetections: [{ id: "one", visible: false }, { id: "two" }],
            showDetBoxes: false,
            agent: { status: "needs_review", notes: [{ regionId: "two", message: "Check lettering" }] },
            layers: [
              { id: "legacy", type: "text-dialogue", autoFit: true, layoutLines: ["one", "two"] },
              { id: "edited", type: "text-dialogue", autoFit: false, wrapMode: "bubble", wrapWidth: 136.32 },
            ],
            inpaintMasks: [],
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
      showDetBoxes: false,
      agent: { status: "needs_review", notes: [{ regionId: "two", message: "Check lettering" }] },
      textDetections: [{ id: "one", visible: false }, { id: "two" }],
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

  it("round-trips per-page agent status and notes through main project archive", async () => {
    const dir = await mkdtemp(path.join(os.tmpdir(), "lumina-agent-project-"));
    tempDirs.push(dir);
    const pageImg = path.join(dir, "page.png");
    const lmiPath = path.join(dir, "chapter.lmi");
    await writeFile(pageImg, Buffer.from([137, 80, 78, 71]));
    const payload: ProjectSavePayload = { savePath: lmiPath, project: { activePageIdx: 0, settings: null, pages: [{ fileName: "page.png", filePath: pageImg, naturalWidth: 40, naturalHeight: 60, textDetections: [], layers: [], inpaintMasks: [], agent: { status: "done", notes: [{ regionId: "r1", message: "Verified translation" }] }, backgroundVisible: true }] } };
    await handlers.get(IPC.saveProject)!({}, payload);
    const opened = await handlers.get(IPC.openProject)!({}, lmiPath) as OpenProjectResult;
    expect(opened.pages[0].agent).toEqual({ status: "done", notes: [{ regionId: "r1", message: "Verified translation" }] });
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
