# Selection tools

## Select and transform objects

Choose **Select** (`V`), then click a page object to select it. Drag it to move it; use its transform handles to resize or rotate where supported. You can also select text detections and page layers by clicking their canvas objects or entries in the sidebar. Starting a Lasso or Rectangle drag while the Select tool is active clears area selections.

While dragging text, shape, or image layers, or detection boxes, smart guides show alignment with nearby objects and page edges or center. Objects snap within ~6 screen pixels; blue solid lines span between the moving object and matched object. For page-edge matches, lines span only across the moving object's extent. Guides work with single or multi-selection and disappear on release. Resize handles do not snap.

When a text object is selected, a floating text format bar appears with formatting controls. Click **×** to hide it, or toggle **View > Text format bar** to show or hide it. This preference applies to all projects and persists after restarting Lumina. See the [Text tool](text.md).

Use the Select tool when you want to manipulate existing objects, not mark an image region for cleanup or generation.

## Mark an area

Choose **Lasso** (`L`) and drag a freeform outline around an area, or choose **Rectangle** (`R`) and drag to draw a rectangular area. Release to commit the selection. If the area is too small, no selection is created. A committed area can be repositioned by dragging inside it; click a different selection to make it active.

- Hold **Shift** while drawing to add the new shape to existing selections. Overlapping shapes are merged.
- Hold **Alt** while drawing to subtract the new shape from existing selections. Alt-click an existing selection to remove that whole selection.
- Click empty canvas with no modifier to clear existing area selections.

Use these tools to mark a region for actions such as cleanup or generative fill, rather than selecting a layer object. See the [selection context bar](#selection-context-bar) for available actions. For painting cleanup masks instead, see [Mask tools](masks.md).

## Selection context bar

After committing an area with **Lasso** or **Rectangle**, a floating bar appears beside the active selection. It follows the selection as you pan or zoom the canvas. It is shown while using Lasso, Rectangle, or Pen; switching to another tool hides the bar, but keeps the selection. Press `Escape` or use **Clear selection** to remove selections. Changing pages clears them.

The bar provides actions for the selected area:

- **Convert to text** turns the area into a text detection; with multiple separate selections, the action converts all of them.
- **Clean** removes content in the selected area using inpainting.
- **Generative Fill** generates content inside the area. Local mode requires its model; Cloudflare mode requires credentials. See [Generative Fill](../generative-fill/index.md).
- **Erase** erases content in the area.
- **Layered object** creates an image snapshot of the selected area from the visible background, cleanup, and image layers, including Generative Fill. Text, shapes, and hidden layers are excluded. Source layers remain unchanged; later edits do not update the snapshot.
- **Clear selection** removes the selection without applying an action.

## Right-click menus

Right-click a text layer on the canvas for actions such as cut, copy, duplicate, delete, hide/show, lock, reorder, edit text, and copy text. Some actions depend on the selected object; for example, text mirroring is available for text layers. Related layer operations are covered in [Layer order and visibility](../layers/ordering-and-visibility.md) and [Layers panel](../sidebar/layers-panel.md).

Right-click a detected text region for detection-specific actions: inpaint it, delete it, cycle its status, rerun OCR with an available model, or deselect it. Right-click an empty area of the canvas to deselect text detections. If the pointer is over a locked layer, the menu instead offers **Unlock** and selects that layer. The menu contents depend on the clicked target; this is separate from the selection context bar, which acts on an area selection.

The selection tools operate on page content; they do not paint cleanup masks. See [Mask tools](masks.md) for painting and editing masks, and [Canvas](../canvas/index.md) for navigation.
