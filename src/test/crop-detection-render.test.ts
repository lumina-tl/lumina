import { expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => {
  const page = { naturalWidth: 100, naturalHeight: 100, image: {}, textDetections: [{ id: "text-0" }], inpaintMasks: [], layers: [] };
  const state = { activeTool: "crop", showDetBoxes: true, beforePreview: false, _zoomLevel: 1, getActivePage: () => page };
  const canvas = { render: () => {}, _clearGroups: vi.fn(), _initDeselectClick: vi.fn(), _createTextGroup: vi.fn(() => ({ getAttr: () => null, listening: vi.fn() })), _getTextTransformer: () => null, _updateStatus: vi.fn(), updateBoxToggle: vi.fn() };
  return { state, canvas, addGroup: vi.fn() };
});

vi.mock("konva", () => {
  class Node {
    children: Node[] = [];
    add(node: Node) { this.children.push(node); }
    getChildren() { return this.children; }
    on() {}
    setSize() {}
    size() {}
    getLayer() { return null; }
    clip() {}
    draw() {}
    destroy() {}
    listening() {}
  }
  return { default: { Stage: Node, Layer: Node, Rect: Node, Image: Node } };
});
vi.mock("../renderer/lib/state", () => ({ state: mocks.state }));
vi.mock("../renderer/lib/canvas/index", () => ({ canvas: mocks.canvas, notifyStageCreated: vi.fn(), resetDeselectBinding: vi.fn() }));
vi.mock("../renderer/lib/history", () => ({ history: {} }));
vi.mock("../renderer/lib/canvas/tools/crop-bar", () => ({ hideCropBar: vi.fn(), positionCropBar: vi.fn(), showCropBar: vi.fn() }));
vi.mock("../renderer/lib/canvas/image-adjustments", () => ({ invalidateAdjustedSource: vi.fn() }));
vi.mock("../renderer/lib/canvas/viewport", () => ({ bindPanWhenStageReady: vi.fn(), isSpacePressed: vi.fn(), resetPanBinding: vi.fn() }));
vi.mock("../renderer/lib/canvas/tools/text", () => ({ renderLayerTextNodes: vi.fn() }));
vi.mock("../renderer/lib/canvas/tools/text/perspective-editor", () => ({ renderPerspectiveEditor: vi.fn() }));
vi.mock("../renderer/lib/canvas/detection/groups", () => ({ addDetGroupToLayer: mocks.addGroup }));
vi.mock("../renderer/lib/canvas/detection/group-registry", () => ({ groupRegistry: { textGroups: () => [] } }));
vi.mock("../renderer/lib/canvas/tools/select/interactions", () => ({ bindStageInteractions: vi.fn(), resetStageBinding: vi.fn() }));
vi.mock("../renderer/lib/canvas/tools/text/interactions", () => ({ bindStageInteractions: vi.fn(), resetStageBinding: vi.fn() }));
vi.mock("../renderer/lib/canvas/tools/paint/index", () => ({ bindPaintTool: vi.fn(), resetStageBinding: vi.fn() }));
vi.mock("../renderer/lib/canvas/tools/pen", () => ({ bindPenStage: vi.fn(), resetPenStage: vi.fn() }));
vi.mock("../renderer/lib/canvas/detection/selection", () => ({ applyTextSelection: vi.fn() }));
vi.mock("../renderer/lib/canvas/rubberband", () => ({ bindRubberband: vi.fn(), resetRubberbandBinding: vi.fn() }));
vi.mock("../renderer/lib/canvas/tools/text/rotate-zone", () => ({ bindRotateZone: vi.fn(), resetRotateZoneBinding: vi.fn() }));
vi.mock("../renderer/lib/canvas/tools/paint/mask-edit", () => ({ renderMaskEditOverlay: vi.fn(), hideMaskEditBar: vi.fn() }));

it("renders detection boxes when crop tool is selected outside a crop session", async () => {
  vi.stubGlobal("document", { addEventListener: vi.fn(), getElementById: () => ({ clientWidth: 100, clientHeight: 100 }) });
  await import("../renderer/lib/canvas/render");
  mocks.canvas.render();
  expect(mocks.canvas._createTextGroup).toHaveBeenCalledOnce();
  expect(mocks.addGroup).toHaveBeenCalledOnce();
  vi.unstubAllGlobals();
});
