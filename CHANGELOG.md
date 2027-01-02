# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

### Added

- **Crop.** Adjust page boundaries non-destructively with an interactive crop tool.
- **Models.** Show estimated download sizes for missing models when available.
- **Canvas.** Retranslate detected dialogue from the object context menu.

### Changed

- **Retranslation.** Review previous wording and suggest equally accurate alternatives.
- **Perspective.** Add surface picking, edge handles, margin, and session-based undo.
- **Image adjustments.** Reuse unchanged previews and group slider updates by frame.
- **Text layout.** Preview text reflow while resizing box sides on canvas.
- **Generative fill.** Place new layers at the bottom of the stack and lock them by default.
- **Free text.** Position new layers by object location, above overlapping objects.
- **Dropdowns.** Use consistent Lumina-styled menus across inspectors, tools, and settings.

### Fixed

- **Crop.** Restrict detection, OCR, translation, inpainting, and generative fill to crop bounds.
- **Detection.** Show detection boxes while Crop is selected but not being adjusted.
- **Masks.** Select and reveal inpaint masks linked to canvas-selected dialogue layers.
- **Layers.** Reveal the selected canvas object in the layer list automatically.
- **Perspective.** Keep selection outlines aligned with perspective corners after committing.
- **Text formatting.** Preserve text selection when choosing typography dropdown options.
- **Perspective.** Correct vertical warp geometry and retain previews for large layers and high zoom.
- **Perspective.** Keep corner handles above layers and prevent accidental selection while dragging.
- **Retranslation.** Fix canvas not showing updated text after retranslating a line.
- **Recent archives.** Reopen imported ZIP, CBZ, and RAR files from landing recents.
- **History.** Undo and redo page reorders and active-page edits in chronological order.
- **Layered objects.** Include visible image layers, including Generative Fill, in selection snapshots.
- **Text layout.** Reflow text when resizing box sides with Alt.
- **Text layout.** Preserve wrapping behavior when changing font size.
- **Text layout.** Prevent excessive widening and displacement of translated vertical text boxes.
- **Detection boxes.** Preserve overlay visibility when reopening projects.
- **Pipeline.** Prevent inpaint model loading from delaying concurrent translation requests.
- **Detection boxes.** Restore visibility correctly after undoing or redoing inpaint.
- **Detection boxes.** Preserve individually hidden boxes when inpaint changes overlay visibility.
- **Image adjustments.** Keep the modal open and updated during undo and redo.
- **Image adjustments.** Keep sidebar visibility icons synchronized with modal changes.
- **Tone curve.** Prevent duplicate points when clicking existing curve positions.
- **Layer thumbnails.** Reflect image adjustments and flips in previews.

## [0.8.0] - 21-12-2026

### Added

- **Image properties.** Adjust image transforms, blending, color, and curves non-destructively.
- **Image rendering.** Support non-destructive adjustments, blend modes, and independent flips.
- **Smart guides.** Snap moving objects to nearby objects and page edges with alignment guides.
- **Fit box to text.** Fit text layer boxes with one click.
- **Text format bar.** Access formatting controls when selecting a text object.
- **Perspective transform (preview).** Transform layers with corner handles.
- **Clone Stamp tool.** Sample and paint image details onto the Cleanup layer.
- **Rename layers.** Assign custom names to text, image, and shape layers.
- **Layer context menu.** Duplicate, lock, hide, delete, re-translate, or relink layers.
- **Comic archives.** Import ZIP, CBZ, and RAR files; export pages as ZIP or CBZ.
- **Relink missing images.** Restore missing image layers from the canvas layer list.
- **Discord Rich Presence.** Show activity status and reconnect from General settings.
- **External image layers.** Paste clipboard images or drag image files onto the canvas.
- **Plain-text paste.** Paste text with Lumina typography while editing text.
- **Generative fill.** Fill selected areas with FLUX.2 Klein 4B.
- **Per-detection inpaint.** Inpaint one detection from its context menu.
- **Back to landing.** Return to project selection with unsaved-change handling.

### Changed

- **Layers panel.** Show thumbnails for shape, image, and background layers.
- **Generative Fill.** Add new results as image layers instead of masks.
- **Text format bar.** Hide or restore the bar through the View menu; preference persists.
- **Text format bar.** Scale controls with canvas zoom and keep them spaced beside selected text.
- **Image export filenames.** Preserve source names for single-page exports; number multi-page exports.
- **Settings organization.** Clarify settings categories and show auto-save options only when enabled.
- **Page reordering.** Support undo and redo after drag-and-drop reordering.
- **Detection layers.** Keep detections selectable as Untitled dialogue layers after Clean Only.

### Fixed

- **Image properties.** Close adjustments on outside clicks and keep inactive controls visible.
- **Image adjustments.** Show neutral slider values without misleading filled tracks.
- **Text editing.** Keep wrapping stable when resizing text boxes from corners.
- **PSD shape export.** Avoid double-translating and clipping stroked shape layers.
- **Project saving.** Preserve pipeline completion flags and dotted filenames in saved projects.
- **System font scanning.** Discover fonts in nested directories and symlinked folders.
- **Font picker.** Keep filtered rows and resized panel dimensions up to date.
- **Manual detection pipeline.** Preserve OCR and translations when adding detections before pipeline runs.
- **Text edit layout.** Match wrapping and line spacing between canvas and text editor.
- **PSD export.** Improve text layout; preserve rotation and export separate files per page.
- **Image layers in projects.** Preserve imported layers and flag missing source images in exports.
- **Text cursor visibility.** Keep the cursor visible when returning to text during editing.
- **Auto-fit text layout.** Preserve fitted text boxes when zooming or refreshing the canvas.
- **Selected text sizing.** Apply font-size changes to selected text while editing.
- **Rich-text editing.** Prevent typography changes from corrupting selected text layout.
- **ONNX graph cache.** Rebuild optimized graphs when model, runtime, provider, settings, or outputs change.
- **Undo while editing.** Apply undo and redo to text edits before earlier canvas changes.
- **Text draft preservation.** Keep uncommitted text when zooming or changing typography.
- **Detection visibility after inpaint.** Hide old detection boxes and badges when adding manual detections.
- **Manual detection selection.** Preserve detection links after Clean Only removes empty dialogue layers.
- **Manual OCR visibility.** Keep OCR text from covering uncleaned detection boxes.
- **Selection context bar.** Restore the bar after switching images.
- **Selection auto-scroll.** Prevent viewport jumps when starting lasso or rectangle selections.

## [0.7.0] - 04-12-2026

### Added

- **Text mirroring.** Mirror text left–right or top–bottom from its context menu.
- **Object context menu.** Right-click objects to copy, duplicate, delete, arrange, lock, or edit them.
- **outer glow effect with customizable presets and controls.** Added a new outer glow effect with customizable presets and controls for text and other elements.
- **Text gradients.** Added gradient popover with presets, styles, angle, and reverse controls.
- **Vertical text alignment.** Added Top/Middle/Bottom vertical align next to horizontal alignment (default Middle).
- **Adaptive paint cursor.** Brush circle and crosshair cursors now automatically invert against the canvas so they remain clearly visible on white pages.
- **Movable text format bar.** Draggable, flippable, and auto-hides while typing.
- **Text behind objects.** Cut out foreground objects from selections so text layers can sit behind artwork.
- **Selection auto-scroll.** Automatically pans the viewport when dragging lasso or rectangle selections near canvas edges.
- **Pen tool with vector shapes.** Added Bezier Pen tool (`P`) for creating selections or editable vector shape layers with fill, stroke, and direct anchor/handle editing.
- **Individual model unloading.** Added a remove button on each active model tag in the resource monitor to unload models one at a time.
- **Nightly update channel.** Added a Stable/Nightly update channel selector in General settings and automated nightly builds on every `main` commit.
- **Layer locking.** Added a lock/unlock toggle on each layer to prevent accidental selection, movement, editing, or deletion.
- **Project thumbnails on landing page.** Recent `.lmi` projects now display a viewport snapshot thumbnail captured on save.
- **Folder import and page context menu.** Import entire folders of manga pages recursively and close individual, other, or all pages from the page strip context menu.
- **Batch pipeline mode.** Added a Single Page / Batch mode selector to the pipeline bar with per-page stage completion markers so completed stages are skipped on subsequent batch runs (thanks @AlanSanchez06).
- **Tiled text detection.** Splits tall or high-resolution pages into overlapping tiles and merges detections with NMS for reliable detection on long strips (thanks @AlanSanchez06).
- **Direct inpaint mask editing.** Select an inpaint mask and use the brush or eraser to paint directly onto it with undo/redo support (thanks @AlanSanchez06).
- **Export OCR text.** Added **File → Export OCR text...** to save original and translated dialogue across all open pages to a `.txt` file (thanks @AlanSanchez06).
- **Spanish localization.** Added Spanish UI translations, model descriptions, release notes, and `README.es.md` (thanks @AlanSanchez06).
- **Dialogue group visibility toggle.** Added a virtual Dialogues row in the layer list to toggle all dialogue layers at once (thanks @AlanSanchez06).
- **Pen tool line mode and stroke styles.** Added a Line mode to the Pen tool for open paths with Shift-snap 45° angles, plus stroke dash presets (`Solid`, `Dashed`, `Dotted`, `Dash-Dot`), line cap/join options, and stroke width up to 200 px.
- **Layer copy, cut, and paste across pages.** Copy (`Ctrl+C`), cut (`Ctrl+X`), and paste (`Ctrl+V`) selected text, shape, and image layers within a page or across different pages.
- **Before / After preview toggle.** Added a non-destructive `Before` toggle button next to the zoom controls (shortcut `\`) to preview the original unedited page without altering layer visibility.
- **Linux AppImage auto-updates.** Added Linux update feeds (`linux-cpu` and `linux-cuda`) and `.blockmap` generation for differential AppImage updates.
- **WebP export.** Added WebP as an image export format with quality control and file size estimation (thanks @AlanSanchez06).
- **Model RAM target.** Added a configurable RAM budget (minimum 4 GB, default 8 GB) in Settings → General to unload idle AI models when backend memory usage exceeds the target (thanks @AlanSanchez06).
- **Inpaint retry variants & blending.** Choose 2–6 distinct AI cleanup results in Settings → General, apply one, or automatically blend two or paint to keep selected areas from each.
- **Character-level text wrap fallback.** Long words that exceed a narrow text box now wrap onto the next line instead of clipping horizontally.
- **Mask editing mode.** Edit inpaint patches with a bbox outline, optional alpha overlay, and brush/eraser/bucket tools.

### Changed

- **Clean Only layer list.** Text detection no longer creates empty `Untitled` dialogue layers until OCR/translation runs.
- **Solid-color bubble cleanup.** Uniform-background speech bubbles are now cleaned directly without loading the LaMa ONNX model, speeding up cleanup and saving memory (thanks @AlanSanchez06).
- **Parallel translate and inpaint.** Translation and inpainting now run concurrently in the Full Pipeline and can be triggered independently, with combined progress notifications.
- **Pipeline stage snapshots & auto-save.** Pipeline runs now snapshot history after each stage, report the exact failing stage on error, and silently save open `.lmi` projects on completion (thanks @AlanSanchez06).
- **Post-inpaint detection box toggle.** The detection box visibility toggle in the pipeline bar remains enabled after inpainting so boxes can still be inspected on demand (thanks @AlanSanchez06).
- **Inverted text tool cursor.** Replaced the default OS text cursor on the canvas with an inverted I-beam reticle for better visibility across light and dark pages.
- **Scroll-wheel numeric controls.** Tool option inputs and sliders (stroke width, brush size, opacity, hardness, tolerance) now support mouse-wheel adjustments (hold `Shift` for larger steps).
- **Visible update installation progress.** App updates now show a visible progress bar during installation and provide in-app status feedback.
- **Photoshop-style object rotation.** Replaced the dedicated rotation anchor handle with a rotation zone around the outside of selected bounding boxes (with Shift-snap to 15° increments).
- **Clean Only OCR option.** Running the Clean Only preset now prompts whether to also run OCR and translation.
- **Folder-grouped image export.** Pages imported from a folder are exported into a matching subfolder, while individually imported images export directly to the chosen directory.
- **Selection-to-detection workflow.** Converting a rectangle or lasso selection to a detection box keeps the active drawing tool selected for faster multi-box creation.
- **Cleanup mask prompt on paint.** Using the brush, eraser, or bucket without an existing cleanup mask now opens a confirmation modal to create one immediately instead of showing a passive toast hint.
- **Standalone base Python & runtime delivery.** Moved the bundled Python and DirectML/CPU ONNX Runtime packages into standalone runtime archives downloaded on first launch, keeping installers slim and enabling smaller differential app updates.

### Fixed

- **Text resize layout.** Free-transform now scales type uniformly with the box on both Select and Text tools (line breaks stay stable); Alt scales from center like Photoshop.
- **Per-page detection box visibility.** Detection and inpaint now toggle detection box overlays per page instead of globally across all open pages.
- **GPU VRAM growth across runs and tiles.** Disabled power-of-two CUDA arena expansion across ONNX models and enabled GPU arena shrinkage after each RF-DETR inference.
- **False text rotation.** Fixed over-aggressive slant detection tilting straight dialogue bubbles.
- **Update installer freeze on Windows.** Fixed update installations stalling or failing due to background process file locks.
- **Settings reset on update.** Fixed app settings resetting to defaults after updates.
- **Manual clean over inpainted areas.** Fixed "Clean area" sampling the original image instead of existing inpaint/cleanup layers.
- **Selection persistence on Select tool.** Fixed active selections not clearing when clicking on the canvas or objects with the Select tool.
- **Tool cursor color inversion.** Fixed paint, selection, and pen tool cursors not inverting against bright/white canvas backgrounds.
- **Image layer export failure.** Fixed export crashing with a `drawImage` error after reopening saved projects containing layered objects.
- **Pasted image resizing.** Image-layer dimensions now persist after resizing pasted image objects.
- **AMD/Intel GPU provider selection.** Avoided selecting `CUDAExecutionProvider` on non-NVIDIA Windows GPUs so DirectML is chosen without a slow fallback.
- **Stage recreation cursor handlers.** Rebound hover and selection handlers whenever the Konva stage is recreated after closing all pages.
- **Post-update startup timeout.** Increased the Python backend health-check timeout to 45s for cold starts after updates.
- **Backend startup error reporting.** Added Python interpreter validation (`LUMINA_PYTHON` support) and clearer startup/model-registry error messages.
- **DirectML vs CUDA runtime selection.** Fixed leftover CUDA runtimes in user data overriding the provider bundled with a newly installed DirectML build (thanks @AlanSanchez06).
- **Spanish & Indonesian UI localization.** Completed Spanish translations for the Font Market and release notes, and synchronized missing Indonesian UI keys (thanks @AlanSanchez06).
- **Text box premature line wrapping.** Fixed manual and resized text boxes wrapping lines at 65%–76% of the box width instead of using the full box width.
- **Pipeline resume & rerun prompt.** Resumes from remaining stages instead of restarting from detection, and confirms before rerunning a completed pipeline.
- **Runtime hash verification.** Required both runtime version and SHA-512 to match before skipping runtime updates.

### Removed

- **PaddleOCR-VL OCR model.** Removed the experimental `paddleocr_vl` OCR model, its `tokenizers` dependency, and associated documentation.

## [0.6.0] - 23-11-2026

### Added

- **Font market and recommendations.** In-app catalog and Google Fonts browser with live previews, curated manga categories, and one-click in-app or Windows user-space installation.
- **Interactive canvas scrollbars.** Adaptive contrast horizontal and vertical scrollbars with pan shortcuts (Alt/Shift+Scroll).
- **Auto-expand vertical text boxes.** Automatically reflows narrow vertical detection boxes into horizontal bubble proportions upon translation.
- **Floating text formatting toolbar.** Quick font, color, size, and style controls anchored above active text boxes.
- **Multi-color and multi-font rich text.** Character-level styling with full undo/redo support and Photoshop PSD export.
- **Streaming pipeline progress.** Real-time per-box and per-patch progress indicators for OCR, inpainting, and detection.
- **Canvas and layer multi-selection.** Marquee selection, multi-node transform, batch typography updates, and bulk deletion.
- **Live extraction progress bar.** Real-time progress bar tracking during CUDA runtime extraction (#1).
- **Full-page context for line re-translation.** Single-layer re-translation supplies full dialogue context to the LLM.
- **Cross-page dialogue context.** Carries over trailing dialogue lines across page boundaries for consistent translation tone.
- **Linux support and packaging.** Cross-distro desktop support (Wayland/X11), AppImage targets for CPU and CUDA, and dev runner (thanks @kouzen-neo).
- **Cross-platform CUDA runtime delivery.** Dedicated standalone runtime releases for Windows and Linux with backward compatibility.

### Changed

- **Border width stepper increment.** Changed typography border width step from 0.5 to 1.

### Fixed

- **CUDA extraction progress parsing.** Fixed 7-Zip stdout progress parsing stall during CUDA installation (#1).

## [0.5.0] - 07-11-2026

### Added

- **Real-time resource monitoring.** Status bar chip displaying live CPU load, system RAM, dedicated GPU VRAM (via NVIDIA NVML), and active AI models count. Clicking opens a detailed breakdown popover with usage progress bars and an "Unload Models" quick action to purge idle model weights from VRAM/RAM.
- **Custom confirmation dialogs.** Replaced native Win32 message boxes and browser alert prompts with dark glassmorphic dialogs matching Lumina's design system. Used for unsaved changes guard (Save / Don't Save / Cancel) on window close and project switches, as well as model file deletion.
- **Delete downloaded models in settings.** Delete button added to the Models settings tab to remove installed model files from disk and unload ONNX sessions from memory/VRAM (thanks @AlanSanchez06).
- **Manual inpaint & erase area from selection.** Selection context bar now provides "Clean area" to inpaint arbitrary user-selected regions and "Erase area from masks" to clip out overlapping inpaint masks (thanks @AlanSanchez06).
- **Compact selection context bar.** Redesigned the floating selection bar into a compact pill using Lucide icons and concise labels with uniform flat buttons.
- **PDF document export.** Combine and export rendered pages in project sequence into a single PDF document using pdf-lib (thanks @B0bul0).
- **Pipeline preset dropdown.** "Run All" split button lets you pick "Full Pipeline" or "Clean Only" preset. Choice persists across sessions.
- **Save as PSD document.** Added support to export pages as Photoshop (PSD) documents. This feature is currently in preview.
- **"What's New" & Developer Notes dialog.** Interactive modal window that parses `CHANGELOG.md` and displays localized release announcements upon version updates, complete with actionable shortcuts to Settings and manual access from the Help menu.
- **Minimizable download progress to status bar.** Floating download progress card can now be minimized directly to a compact status bar chip, keeping the workspace and page strip clear while displaying live percentage and speed. Clicking the status bar chip restores the full floating card.
- **Redesigned translation settings UI.** Replaced legacy provider dropdown and raw input fields with responsive provider cards (Google Gemini, OpenRouter, xAI / Groq, Custom OpenAI), target language selector with popular comic translation presets and custom code support, interactive placeholder chips, and quick reset/clear actions.

### Changed

- **Koharu Layout RF-DETR Seg switched to FP16.** Switched weights to the optimized FP16 export (`koharu-layout-rfdetr-seg-2xl-1152-fp16.onnx`), cutting VRAM usage from ~5.9 GB down to ~3.2 GB (~45% reduction) and doubling inference speed. Requires re-downloading the model from Settings → Models if previously installed.
- **General comic localization prompt template.** Overhauled `prompts/translate-default.md` into a neutral, highly capable localization instruction focused on dialogue naturalness, speech bubble spatial constraints, OCR cut-off reconstruction, and register matching without language-specific hardcoding.
- **Baberu OCR token ceiling and description.** Raised `MAX_NEW_TOKENS` from 128 to 256 in the backend config to match Baberu OCR v1.2, allowing dense bubbles to decode completely, and updated model documentation.

### Fixed

- **RF-DETR Seg memory overflow into system RAM.** Resolved GPU VRAM spiking to 100% and paging onto shared system memory by adopting FP16 weights and auto-casting input tensors in the detection pipeline.
- **Translation provider & secrets persistence.** Fixed an issue where closing the settings modal from other tabs or opening saved project files caused the active translation provider to revert to Gemini and wiped out configured API keys due to stale DOM reads and single-key vault loads. All vault keys are now retrieved in parallel, and opening projects preserves user-level provider preferences.
- **Translation settings link in pipeline bar.** Fixed shortcut button in pipeline dropdown linking to non-existent `"translate"` tab instead of `"translation"`.
- **Baberu OCR text truncation.** Long narration and dialogue bubbles are no longer cut off mid-sentence, backed by Baberu OCR v1.2 weights and 256-token decoding.
- **Rotated text in-place editor alignment.** In-place textarea now rotates around its top-left origin to match the Konva group and transformer coordinates when editing rotated/slanted text layers, instead of rendering as an unrotated detached rectangle.
- **Selection marquee and context bar sync on zoom/pan.** Marching ants overlay and floating action bar now correctly re-anchor and scale during wheel zoom and pan operations instead of desynchronizing.
- **Canvas transformer hit-test isolation.** Interacting with transformer anchor handles or rotation controls no longer accidentally starts brush strokes, text layer creation, or marquee selection (thanks @ididi404).
- **OCR live bounding box flush.** Modified or resized detection boxes on the canvas are now synchronized immediately before cropping, ensuring OCR runs on the exact edited coordinates (thanks @ididi404).
- **Page strip drag-and-drop reordering.** Dragging thumbnails in the bottom page strip now correctly reorders pages, with a visible drop indicator showing where the page will land.
- **Black canvas after deleting all pages.** Importing images from the landing screen no longer shows a blank black canvas.
- **Undo selection marching ants clearing.** Reverting to an initial state without selections now properly resets transient marquee selections, removing lingering marching ants and hiding the floating context bar.
- **Translation target layer alignment after reordering.** Pipeline translation and per-line re-translation now use bidirectional layer-detection ID lookups (`dialogueLayerForTextIdx` and `textIdxForLayerId`) instead of raw array indices, preventing translated text from landing on the wrong layer after drag-and-drop reordering.
- **Layer deletion detection index synchronization.** Deleting a layer from the sidebar or canvas now cleanly removes its mirrored detection box and shifts or clears `_selectedTextIdx`, preventing out-of-bounds indices and stale box selection.
- **PSD export progress toast updates.** Dynamic Island and pipeline sub-capsule now correctly reflect real-time page export progress (`(cur/total)`) via `ui.updateToast`.
- **In-place text editor cancellation.** Pressing `Escape` while editing text in place now cancels editing without committing changes, preventing accidental layer deletion when text was cleared.
- **Multi-page PSD artboard layout for varied page sizes.** Grid layout calculation now measures max column widths and max row heights independently, preventing artboard overlaps and canvas clipping when pages have differing aspect ratios or resolutions.

### Removed

- **Anthropic compatible protocol.** Removed Anthropic Messages API client, dependencies, and settings switches in favor of the industry-standard OpenAI `/v1/chat/completions` protocol for all custom and self-hosted inference (Ollama, LM Studio, vLLM, etc.).
- **Bubble detections.** Detection pipeline no longer returns or processes speech bubble boxes — only text boxes and the full-page text mask (RF-DETR-seg) are kept. This simplifies the pipeline and reduces unnecessary compute on unused classes.

## [0.4.0] - 13-09-2026

### Added

- **Fresh UI redesign.** Compact top menu bar (File/Edit dropdowns), frameless window with native title bar controls (minimize/maximize/close), floating draggable pipeline pill with inline model selectors, header dynamic island, docked sub-capsule notifications with one-click error copying, direct numeric inputs for paint tools, bottom gallery dock with drag-and-drop page reordering, refined glassmorphic Settings & Export modals, minimal welcome landing screen, and modern context menus.
- **Typography inspector redesign & font preview.** Redesigned type section controls (custom color swatch inputs, segmented alignment, glassmorphic steppers) and live font family rendering in the font picker dropdown and trigger.
- **Layer list: double-click to edit.** Single-click now only selects the layer; double-click expands the inline editor (textarea). Applies to both sidebar rows and canvas text-node double-clicks.

### Fixed

- **Modal overlays render above floating pipeline bar.** Increased overlay z-index so Settings, Export, and progress dialogs cleanly layer over the draggable pipeline bar.
- **Masks now visible in export preview.** Previously, the export window only showed text layers — inpaint and cleanup masks were missing because mask images weren't loaded before compositing.
- **Undo/redo no longer flickers.** Mask images are now preserved across snapshots when the file path hasn't changed, eliminating the 1-frame flash of the bare background during undo/redo.
- **Eraser tool now responds immediately during drag.** Previously the eraser appeared delayed because the blit fast-path (source-over) couldn't reflect erased pixels — it now re-composites the affected region so visual feedback is instant.
- **Font fitting no longer shifts on zoom.** Text word-wrapping is now pre-computed using image-space measurements and passed to Konva.Text with `wrap: 'none'`, preventing Konva from re-wrapping at zoom-dependent stage-space sizes where sub-pixel rounding differences caused line breaks to shift.
- **Layer and mask list items are numbered.** A visible index is shown on each row for easier identification and reorder reference.

### Changed

- **Memory pressure watchdog.** Replaced blanket model unload with LRU eviction based on native memory queries (NVML for CUDA VRAM, Win32 `GlobalMemoryStatusEx` for system RAM). Models stay resident under 80% threshold; only idle ones (>5 min) get evicted. Set `LUMINA_KEEP_MODELS=1` to disable entirely.
- **Better logging for development.** Consistent leveled logging across Python backend and Electron frontend. Set `LUMINA_LOG_LEVEL=debug` in `.env` for verbose per-step output.
- **Layer list now reflects visual stacking order.** Index 1 in the list is the topmost layer visually; layers lower in the list sit underneath. Previously the list order was inverted relative to the canvas.
- **OCR text normalization option.** New setting in Settings → General to normalize OCR text case: as-is (default), lowercase, or uppercase.
- **Frontend codebase refactor.** All TypeScript renderer code reorganized for maintainability — files grouped into logical folders, filenames standardized to kebab-case, and comments simplified to short JSDoc.
- **Global font size is session-only.** Font size no longer persists across app restarts — it always resets to auto-fit. Per-layer font sizes are unaffected.
- **Font size preset menu includes Auto.** The size dropdown now has an "Auto" option to reset back to box-fitted sizing.
- **Page strip always visible.** The bottom page strip no longer hides when only 1 page is open. Scrolls to active page automatically when many pages overflow.

## [0.3.4] - 08-09-2026

### Fixed

- **Source images no longer deleted when closing the app.** Previously, opening a `.lmi` project extracted its source images into the temp cache, and closing the app — or restarting the backend (e.g. after a CUDA runtime download) — wiped the entire cache, deleting the extracted source images while the project was still open. Extracted projects are now only cleaned up when the app truly quits.

## [0.3.3] - 08-09-2026

### Fixed

- **Brush strokes no longer vanish after save and reopen.** Previously, strokes could be silently dropped due to a timing issue — now they are always saved before the project file is written.
- **Undo/redo after brushing works reliably.** Previously, undoing right after a brush stroke could skip the step — now it always restores correctly.
- **Export window thumbnails load correctly.** Previously, thumbnails in the export sidebar could disappear on pages that weren't actively being viewed — now they always show.
- **Re-translate now follows surrounding context.** Previously, re-translating a single line could produce a literal result that ignored the tone of earlier lines — context is now always included in the prompt.
- **Inpaint patches no longer bleed into neighbouring boxes.** Previously, context-padding from adjacent detection boxes could overlap and produce visual artifacts. Each patch now detects whether its padded crop overlaps another — clamping the alpha when it does, preserving smooth feathering for isolated boxes.
- **Failed CUDA extraction cleans up partial files.** Previously, a failed extraction could leave a corrupted runtime directory — now the directory is removed on failure so the next launch re-downloads cleanly.

### Changed

- **Font fitting adapts to box shape.** Previously, all boxes used the same width/height usage ratio regardless of aspect ratio — now tall boxes use more width and wide boxes use more height, producing larger, better-fitted text.
- **Translation only fetches the API key for the active provider.** Previously, every translate or retranslate request fetched all four vault keys via IPC (causing repeated MISS logs for unused providers) — now only the relevant key is loaded.
- **CUDA runtime installation now shows extraction progress.** Previously, the progress indicator froze at 100% during the extraction phase — it now shows "Extracting CUDA runtime…" so users know the app is still working.

## [0.3.2] - 07-09-2026

### Fixed

- **CUDA runtime download failed after finishing (then re-downloaded on every launch)**: the downloaded archive was never finalized to its final name, so verification always failed and the app restarted the download from scratch. The download is now finalized correctly and verified before the runtime is used — a failed download no longer forces a re-download on the next launch.

## [0.3.1] - 07-09-2026

### Changed

- **Silent one-click installer**: updates and fresh installs no longer show the NSIS wizard — the app installs quietly into your user folder and relaunches, just like VS Code. (Install location is fixed per-user, which also keeps differential updates consistent.)

## [0.3.0] - 07-09-2026

### Changed

- **Fresh new app icon**
- **CUDA installer is now small**: the ~1.4 GB ONNX Runtime is no longer bundled in the installer. The app downloads it once into your user folder on first run (progress shown in Settings → Models) and verifies it before use — making every update after this one a small differential download. **CUDA users updating to this version will download the runtime once; later updates won't re-download it.** DML installs are unaffected.
- **Resize detection boxes from any edge**: the edges now work too, not just the corners.
- **Text boxes rotate with their content**: the whole box tilts with the text, like in Photoshop.
- **Enter to commit text edits**: pressing Enter in the layer list editor saves; Shift+Enter inserts a newline.
- **Undo/redo while editing text**: Ctrl+Z/Y inside the editor keeps it open so you can keep typing.
- **Live GPU badge per model**: shows the engine each model actually runs on (CUDA / DirectML / CPU).
- **API key tutorial link in Settings → Translation**: step-by-step guide in the docs.
- **Opening and browsing large images is much smoother**: long-strip manhwa pages load faster, and zooming/panning no longer stutters, even while OCR is running.
- **Smarter page thumbnails**: long-strip pages now show a real panel instead of a thin sliver.
- **More natural Indonesian translations**: translated dialogue now consistently uses standard Indonesian (e.g. "tidak" rather than "nggak"/"gak") unless the line is shouted or angry, with examples to keep it consistent.

### Fixed

- **Zooming into pages no longer turns them blurry**: artwork stays pixel-sharp at any zoom level.
- **Zooming in and out quickly no longer makes memory and CPU usage spike**.
- **Progress toasts showing raw placeholders**: the OCR and translate progress messages now show the real box/text count instead of `{{count}}`.
- **Re-translating a single line lost the surrounding context**: the app now sends the full conversation up to that point, so names and tone stay consistent with the rest of the page.

## [0.2.1] - 05-09-2026

> ⚠️ **0.2.0 withdrawn** — the 0.2.0 installers were pulled due to installer bugs (oversized `app.asar` and a console window popping up during CUDA extraction). The 0.2.0 changelog entry remains for reference at [CHANGELOG.md#020---05-09-2026](https://github.com/lumina-tl/lumina/blob/main/CHANGELOG.md#020---05-09-2026).

### Fixed

- **CUDA installer no longer pops a console window**: extracting the ~1.5 GB CUDA runtime used to open a separate terminal during setup. Extraction now runs inside the installer process itself, driving the native progress bar — no terminal.
- **Installers are dramatically smaller**: the app package (`app.asar`) was accidentally including the previous build's entire unpacked output (a second full Electron runtime, ~1.7 GB). It's now limited to the actual app code (~2 MB), shrinking both the DML and CUDA installers significantly.

## [0.2.0] - 05-09-2026

### Added

- **Differential updates**: starting with this version, updating is much smaller and faster — the app only downloads the changed parts of the new version instead of the whole installer again, and installs it automatically when you launch.
- **CUDA installer variant**: for NVIDIA GPU users, a separate `Lumina-Setup-CUDA` installer is available — **highly recommended** if you have an NVIDIA GPU, otherwise stick with the regular (DML) installer.
- **New tools**: brush, eraser, paint bucket (flood fill) and eyedropper for editing the new cleanup raster layer (show/hide, opacity, clear, delete) — with a Photoshop-like shortcut
- **Re-OCR a single text box**: if the text reading (OCR) for one bubble came out wrong, right-click it and pick a different OCR model just for that box — no need to redo the whole page. This can also be undone if the new result isn't better.
- **Text now fits the bubble shape**: translated text now follows the actual shape of the speech bubble instead of just a straight box, so it looks neater and sits better inside. If a bubble contains multiple separate text pieces, it keeps the old straight-box behavior to stay safe.
- **Tilted text detection (AngleNet)**: adds a very small, fast model that measures the slant of each text crop, so translated text is rotated to match the original typesetting. It's a global companion model auto-downloaded in the background on first launch.

### Changed

- The text editor (original vs. translated) now uses tabs instead of stacking both fields — saves space and is easier to read.
- Updated the description for the "PP-OCRv6" OCR model: it's now considered ready for regular use (no longer "in development"), works well for long or multi-line horizontal text, but for very long bubbles the "Baberu OCR" model is recommended instead. Tilted/rotated text is still often misread.
- Fixed how images are cropped before OCR — previously a small extra margin was added, which slightly distorted the image and sometimes caused the text direction to be misread (read sideways). This has been removed.
- Redesigned the home screen: it now shows your recent projects and images right away when you open the app.

### Fixed

- Text with line breaks in the middle no longer breaks the layer list or messes up automatic font sizing.
- Bubbles with long or multi-line horizontal text were sometimes wrongly detected as vertical text and rotated 90°, producing garbled/unreadable output. The app is now smarter at recognizing text direction before splitting lines.

## [0.1.0-experimental-preview] - 02-09-2026

Initial release — the first public preview of Lumina, a desktop app that automates manga/manhwa/manhua translation. Text detection, OCR, translation, inpainting, and typesetting run through a local ONNX Runtime backend (translation is the only step that calls external AI APIs), and every step stays editable.
