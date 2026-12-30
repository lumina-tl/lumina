# Perspective transform

Perspective fits a text, image, or shape layer to a slanted surface such as a sign or banner.

1. Select a layer. Choose **Perspective** from its context menu, press `Shift+P`, or use the text format bar button. The shortcut can be changed in settings.
2. The editor opens with the layer's current bounding box as a visible quad. Drag corner handles to adjust individual corners, edge handles to move an edge, or the interior to move the whole surface. Hold `Shift` to constrain movement; hold `Alt` while dragging a corner to mirror its horizontal partner. Arrow keys nudge the last used handle by one image pixel, or ten with `Shift`.
3. Choose **Pick 4** in the session bar to define a new surface. Click four corners in any order. A non-convex set is rejected; click a different fourth point. After four valid points, the editor returns to quad editing. Press `Escape` or choose **Cancel** while picking to keep the current quad. **Undo** and **Reset** remain available in edit mode.
4. Set **Margin** from 0–25% to inset the content within the surface. Text starts at 8%; images and shapes start at 0%.
5. Press `Enter` or choose **Done** to apply. Press `Escape` or choose **Cancel** in edit mode to restore the previous state. Undo during editing affects only the current session; one undo after applying reverses the whole session.

Wheel zoom, Space-drag, and middle-button pan remain available while editing. Changing tools or pages, selecting another layer, saving, or exporting applies the current session first.

Perspective is saved with the layer. Margin is baked into the saved corners; reopening starts with margin at 0%. Choose **Reset Perspective** from the context menu to remove the transform. Double-click text to edit its unwarped content.
