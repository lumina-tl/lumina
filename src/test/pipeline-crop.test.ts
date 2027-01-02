import { beforeEach, expect, it, vi } from "vitest";
import type { Page } from "../renderer/types";

const mocks = vi.hoisted(() => ({ page: null as Page | null, stream: vi.fn(), post: vi.fn(), state: { isRunning: false, isTranslating: false, activePageIdx: 0, pages: [] as Page[], getActivePage: () => mocks.page } }));
vi.mock("../renderer/lib/state", () => ({ state: mocks.state }));
vi.mock("../renderer/lib/i18n", () => ({ t: (s: string) => s }));
vi.mock("../renderer/lib/storage", () => ({ getItem: () => null }));
vi.mock("../renderer/lib/ui", () => ({ ui: { toast: vi.fn(), updateToast: vi.fn(), dismissToast: vi.fn() } }));
vi.mock("../renderer/lib/history", () => ({ history: { snapshot: vi.fn(), snapshotPage: vi.fn() } }));
vi.mock("../renderer/lib/canvas/index", () => ({ canvas: { render: vi.fn() } }));
vi.mock("../renderer/lib/sidebar", () => ({ sidebar: { render: vi.fn() } }));
vi.mock("../renderer/lib/models", () => ({ models: { selectedModel: () => "test" } }));
vi.mock("../renderer/lib/logger", () => ({ log: { debug: vi.fn(), error: vi.fn() } }));
vi.mock("../renderer/lib/canvas/detection/groups", () => ({ flushDetBboxes: vi.fn() }));
vi.mock("../renderer/lib/canvas/detection/selection", () => ({ alignDialogueLayerToDet: vi.fn(), ensureDialogueLayerForTextIdx: vi.fn(), textIdxForLayerId: vi.fn() }));
vi.mock("../renderer/lib/canvas/tools/text/vertical-reflow", () => ({ reflowVerticalLayerBbox: vi.fn() }));
const { ocr } = await import("../renderer/lib/pipeline/ocr");
const { translate } = await import("../renderer/lib/pipeline/translate");

beforeEach(() => {
  vi.clearAllMocks();
  mocks.state.isRunning = false;
  mocks.state.isTranslating = false;
  mocks.page = { filePath: "page.png", naturalWidth: 100, naturalHeight: 100, crop: { x: 20, y: 20, w: 40, h: 40 }, layers: [], textDetections: [
    { id: "outside", bbox: { x: 0, y: 0, w: 10, h: 10 }, text: "outside" },
    { id: "crossing", bbox: { x: 15, y: 25, w: 10, h: 10 }, text: "inside" },
    { id: "inside", bbox: { x: 30, y: 30, w: 10, h: 10 }, text: "inside2" },
  ] } as unknown as Page;
  mocks.state.pages = [mocks.page];
  vi.stubGlobal("document", { getElementById: () => null });
  vi.stubGlobal("window", { lumina: { apiPostStream: mocks.stream, apiPost: mocks.post } });
});

it("maps crop-filtered OCR results to original detections", async () => {
  mocks.stream.mockResolvedValue({ results: [{ index: 1, text: "second" }, { index: 0, text: "first" }] });
  await ocr.run();
  expect(mocks.stream.mock.calls[0][1].boxes).toEqual(mocks.page!.textDetections.slice(1).map((d) => d.bbox));
  expect(mocks.stream.mock.calls[0][1].crop).toEqual(mocks.page!.crop);
  expect(mocks.page!.textDetections.map((d) => d.text)).toEqual(["outside", "first", "second"]);
});

it("does not send text outside crop to translation provider", async () => {
  mocks.post.mockResolvedValue({ results: [{ index: 0, text: "one" }, { index: 1, text: "two" }] });
  await translate.run();
  const request = mocks.post.mock.calls[0][1];
  expect(request.texts).toEqual(["inside", "inside2"]);
  expect(JSON.stringify(request.previousLines)).not.toContain("outside");
  expect(mocks.page!.textDetections[0].translated).toBeUndefined();
});
