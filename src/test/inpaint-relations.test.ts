import { beforeEach, expect, it, vi } from "vitest";
import type { Page } from "../renderer/types";

const mocks = vi.hoisted(() => ({
  page: null as Page | null,
  stream: vi.fn(),
  snapshotPage: vi.fn(),
  choose: vi.fn(),
  render: vi.fn(),
}));
vi.mock("../renderer/lib/state", () => ({ state: { isRunning: false, getActivePage: () => mocks.page } }));
vi.mock("../renderer/lib/i18n", () => ({ t: (s: string) => s }));
vi.mock("../renderer/lib/storage", () => ({ getItem: () => null }));
vi.mock("../renderer/lib/ui", () => ({ ui: { toast: () => "toast", updateToast: vi.fn(), dismissToast: vi.fn() } }));
vi.mock("../renderer/lib/history", () => ({ history: { snapshotPage: mocks.snapshotPage } }));
vi.mock("../renderer/lib/canvas/index", () => ({ canvas: { render: mocks.render, updateBoxToggle: vi.fn() } }));
vi.mock("../renderer/lib/canvas/render", () => ({ invalidateComposite: vi.fn(), getPageRasterSource: () => null }));
vi.mock("../renderer/lib/sidebar", () => ({ sidebar: { render: vi.fn() } }));
vi.mock("../renderer/lib/models", () => ({ models: { selectedModel: () => "lama" } }));
vi.mock("../renderer/lib/logger", () => ({ log: { debug: vi.fn(), error: vi.fn() } }));
vi.mock("../renderer/lib/pipeline/inpaint-variants", () => ({ showInpaintVariants: mocks.choose }));
vi.mock("../renderer/lib/pipeline/inpaint-preferences", () => ({ getRetryVariantCount: () => 1 }));
const { inpaint } = await import("../renderer/lib/pipeline/inpaint");
const box = { x: 10, y: 10, w: 20, h: 20 };
class FakeImage { onload: (() => void) | null = null; set src(_value: string) { queueMicrotask(() => this.onload?.()); } }
beforeEach(() => {
  vi.clearAllMocks();
  vi.stubGlobal("Image", FakeImage);
  vi.stubGlobal("HTMLCanvasElement", class {});
  vi.stubGlobal("window", { lumina: { apiPostStream: mocks.stream } });
  mocks.page = { filePath: "p", fileName: "p", naturalWidth: 100, naturalHeight: 100, textDetections: [{ id: "a", bbox: box }, { id: "b", bbox: { ...box, x: 20 } }], inpaintMasks: [], cleanupMask: null, _selectedMaskId: "manual" } as unknown as Page;
});

it("keeps manual selection while async selected-box result arrives and excludes overlapping detections", async () => {
  let resolve!: (value: unknown) => void;
  mocks.stream.mockImplementation(() => new Promise((r) => { resolve = r; }));
  const page = mocks.page!;
  const running = inpaint.runBoxes([box], ["a", "b"]);
  await vi.waitFor(() => expect(resolve).toBeTypeOf("function"));
  page._selectedMaskId = "later";
  resolve({ patches: [{ bbox: box, sourceBox: box, imagePath: "patch" }] });
  expect(await running).toBe(true);
  expect(page.inpaintMasks[0].detectionIds).toEqual(["a"]);
  expect(page._selectedMaskId).toBe("later");
  expect(mocks.snapshotPage).toHaveBeenCalledWith(page);
});

it("clears removed mask selection on full rerun without changing cleanup selection", async () => {
  const page = mocks.page!;
  page.inpaintMasks = [{ id: "old", bbox: box, imagePath: "old", visible: true, opacity: 1 }];
  page._selectedMaskId = "old";
  mocks.stream.mockResolvedValue({ patches: [{ bbox: box, sourceBox: box, imagePath: "new" }] });
  await inpaint.run();
  expect(page._selectedMaskId).toBeNull();
  page._selectedMaskId = "cleanup";
  await inpaint.run();
  expect(page._selectedMaskId).toBe("cleanup");
});

it("retains multiple detection IDs on retry and does not overwrite a changed selection", async () => {
  const page = mocks.page!;
  page.inpaintMasks = [{ id: "old", bbox: box, sourceBox: box, detectionIds: ["a", "b"], imagePath: "old", visible: true, opacity: 1 }];
  mocks.stream.mockResolvedValue({ patches: [{ bbox: box, sourceBox: box, imagePath: "new" }] });
  mocks.choose.mockImplementation(async (_page, variants, apply) => { page._selectedMaskId = "manual"; const blended = { ...variants[0] }; delete blended.detectionIds; await apply(blended); });
  await inpaint.retryMask("old");
  expect(page.inpaintMasks[0].detectionIds).toEqual(["a", "b"]);
  expect(page._selectedMaskId).toBe("manual");
  expect(mocks.snapshotPage).toHaveBeenCalledWith(page);
});
