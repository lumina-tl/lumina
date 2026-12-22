# Renderer styles

- `base/` — roots, animations, scrollbars, and cards
- `canvas/` — canvas isolation, zoom, viewport, and background
- `downloads/` — download toast and status chip
- `editor/` — layer editor, font picker, and gradient popover
- `header/` — title bar, buttons, menu, and dynamic island
- `landing/` — landing page
- `modals/` — export, dialog, changelog, and font market
- `page-strip/` — page strip and thumbnails
- `pipeline/` — pipeline bar and generative-fill prompt
- `settings/` — settings modal, toggles, models, and translation
- `sidebar/` — sidebar controls, panels, fields, and tabs
- `status-bar/` — resource monitor
- `tools/` — paint, select, and text tool styles
- `ui/` — status dot, context menu, and progress overlay

Import order = cascade order. New rules go in the matching file; if a new file is needed, add its `@import` in the right position.
