# 09 — Composition editor

Full-page visual editor to create and edit slides of type `composition` (see [08](08-slides.md#composition)). Typical example: a background image with a transparent iframe and a clock widget on top.

## Editor layout

```
┌───────────────────────────────────────────────────────────────────────┐
│ ← Slides │ Slide name ✎ │ ↶ ↷ │ 🔍 50% ▾ │ ▦ grid │ ▶ Preview │ Save    │
├──────────┬──────────────────────────────────────────────┬─────────────┤
│ ADD      │                                              │ PROPERTIES  │
│ 🖼 Image  │        ┌──────────────────────────┐          │             │
│ 🎞 Video  │        │    CANVAS (scaled)       │          │ Position    │
│ 🧩 Widget │        │   ┌────────┐   ┌──────┐  │          │ X Y W H     │
│ 🌐 Frame  │        │   │ layer  │   │clock │  │          │ Rotation    │
│ T Text   │        │   └────────┘   └──────┘  │          │ Opacity     │
│ ▭ Shape  │        └──────────────────────────┘          │ Radius      │
│ ⧉ Slide  │                                              │ ─────────   │
│ ▦ Grid   │                                              │ Content     │
├──────────┤                                              │ (form per   │
│ LAYERS   │                                              │  type)      │
│ 👁 🔒 clock│                                              │             │
│ 👁 🔒 frame│                                              │             │
│ 👁 🔒 bg   │                                              │             │
└──────────┴──────────────────────────────────────────────┴─────────────┘
```

- **Top bar**: back to the library, slide name, undo/redo, zoom (fit, 25–200%), show grid/guides, preview, save (with an unsaved-changes indicator).
- **Left panel, top**: palette of layer types to add (click = adds at the center; drag = adds at the drop point).
- **Left panel, bottom**: list of layers from topmost to bottommost; draggable to change the order (z-index); for each one the type icon, editable name, eye (hide), lock (lock).
- **Center**: the canvas at the reference resolution, scaled to fit the available space; checkerboard background outside the canvas.
- **Right panel**: properties of the selected layer (or of the canvas if no layer is selected: resolution, background color and image).

## Canvas interactions

- Click to select; Shift+click for multiple selection; drag on an empty area for a rectangle selection.
- Drag to move; 8 handles to resize; rotation handle above the box.
- Shift while resizing: keeps the aspect ratio. Alt: resizes from the center.
- **Snap**: to the edges and center of the canvas, to the edges and centers of other layers (magenta guides), and to the grid if enabled (configurable step, default 1% or 8px).
- Arrows: move by 1px; Shift+arrows: 10px.
- Double click on a text layer: inline text editing. On other layers a double click jumps to the content's main field in the properties panel (e.g. the Text widget's text). The double click is detected by the editor (two presses on the same layer within 400 ms), not by the browser's `dblclick` event, which doesn't arrive reliably with pointer capture.
- On the canvas the browser's text selection is disabled (except while editing a text), so dragging layers highlights nothing.
- `frame` and `widget` layers are drawn **live** in the editor but with pointer events disabled (a transparent veil on top), so they can be selected and moved.

## Properties panel

**Common to all layers**: name, X, Y, width, height (in px of the reference canvas; saved as percentages), rotation, opacity, corner radius, shadow, locked, hidden.

**Content-specific**:

- _Image/Video_: choice from the media library (modal with upload), fit, position; for videos muted/loop.
- _Widget_: choice of widget and a form for its props generated from the schema (see [10](10-widgets.md)).
- _Frame_: URL, zoom, transparent, reload interval, "Check" button.
- _Text_: text editor with bold/italic/underline/link/lists, font, size, color, horizontal and vertical alignment, padding, background.
- _Shape_: type, fill, stroke.
- _Slide_: choice of an existing slide (excluding those that would create a cycle), with an "Open slide" link.

## Grid tool

The **Grid** button opens a modal to split the canvas (or the selected layer) into N columns × M rows with gap and margins; it creates N×M placeholder layers (empty shapes) that can then be converted into other content ("Replace with…" in the context menu). It is a quick way to build grid compositions, but the result is ordinary free layers.

Quick presets: 2 columns, 3 columns, 2×2, "main + sidebar" (70/30), "main + bottom ticker" (85/15).

## Context menu (right click)

Cut, copy, paste, duplicate, delete; bring to front / forward / backward / to back; align (left, center, right, top, middle, bottom — relative to the canvas or to the selection); distribute (with 3+ layers); "Fit to canvas"; "Replace with…"; lock/unlock.

## Keyboard shortcuts

| Keys                     | Action                       |
| ------------------------ | ---------------------------- |
| Ctrl/⌘+Z, Ctrl/⌘+Shift+Z | undo, redo                   |
| Ctrl/⌘+C, X, V, D        | copy, cut, paste, duplicate  |
| Del / Backspace          | delete                       |
| Ctrl/⌘+S                 | save                         |
| Ctrl/⌘+A                 | select all                   |
| Ctrl/⌘+] / [             | forward / backward one level |
| Shift+Ctrl/⌘+] / [       | to front / to back           |
| Enter (on a text)        | edit the text                |
| Arrows, Shift+arrows     | move by 1 px, by 10 px       |
| Shift while moving       | horizontal or vertical only  |
| Shift on rotation        | in 15° steps                 |
| Esc                      | deselect                     |
| Ctrl/⌘ + wheel, Ctrl/⌘+0 | zoom, fit                    |
| Space + drag             | pan the view                 |

## State and saving

- The editor state is a single document (the composition's `config`) managed with a reducer; undo/redo keep the last 100 versions (continuous changes during a drag count as a single step).
- Saving does `PUT /api/slides/:id`. If the server reports a cycle or an invalid config, the error is shown on the affected layer.
- Local draft in `localStorage` every 10 s, offered for restore if the page is closed with unsaved changes.
- ⏭ Phase 2: concurrent editing lock (warning if another user has the same slide open).

## Preview

The **Preview** button opens the composition in a full-screen modal using `SlideRenderer` in player mode (videos playing, widgets active, no handles).

## Technical requirements

- Move/resize/rotate are implemented **on pointer events**, without external libraries (`client/src/admin/pages/slides/composition/`):
  - `model.ts`: pure, tested geometry (resizing also with rotation, keeping the point opposite the handle or the center fixed; snapping to lines and grid; align, distribute; grid cells and presets);
  - `history.ts`: undo/redo reducer (100 versions; a drag is one step; close-together changes to the same field merge into one step);
  - `ops.ts`: document operations (add, delete, reorder, duplicate…).
- While editing, layers are in **px of the reference canvas** and the array order is the drawing order; on save they become percentages (4 decimals) and `zIndex` = position. When the canvas resolution changes layers stay proportional.
- Snapping uses the layers' boxes (rotated ones too) and the canvas; resizing snaps edges only without rotation. Grid with an 8, 16, 32 or 64 px step.
- Contents are drawn live with the player's renderer (`render/composition/`) and receive no pointer events: above each layer there is a transparent veil that receives them. Locked layers can't be selected from the canvas (only from the list).
- Clipboard in `localStorage`: you can copy and paste between different compositions (with media and included slides); slides that would create a cycle are not pasted.
- Server errors on layers (`config.layers.<i>…`): the layer is highlighted in red on the canvas and in the list and selected, with the message in the properties panel.
- Desktop only (minimum width 1024px): below that, a message invites you to use a larger screen.
- The grid tool creates placeholder shapes (dashed border, transparent fill); with a layer selected it splits that layer instead of the canvas.
- The thumbnail in the library is a sketch of the canvas (background and boxes colored by layer type); ⏭ Phase 2: preview capture.
