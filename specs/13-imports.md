# 13 — Imports (PDF and bulk images)

Imports are used to create **many slides in one go** from files:

- **PDF**: each page becomes an image and an `image` slide is created for each page;
- **Bulk images**: an `image` slide is created for each uploaded image.

In both cases all created slides get an **import tag**, so they can be found, selected and edited in bulk (see [08](08-slides.md#bulk-actions)).

## Flow

```
[Dashboard]                                         [Server]
1. chooses files and options
2. POST /api/imports  ───────────────────────────▶  creates import (uploading) + tag
3. POST /api/imports/:id/files  (n times) ───────▶  stores the files in DATA_DIR/imports/<id>/
4. POST /api/imports/:id/start  ─────────────────▶  status queued → processing queue
                                                     for each page/file:
                                                       → creates media (+ thumbnail)
                                                       → creates image slide + tag
                                                       → (optional) adds to the channel
5. ◀── WS import:progress (each item) ────────────
6. ◀── WS import:progress (completed) + notification
```

- The user can close the window after step 4: the import continues on the server and when it finishes a notification arrives in the bell.
- The original files in `DATA_DIR/imports/<id>/` are deleted when processing ends (the PDF is not kept).

## Options

Common to PDF and images:

| Option             | Default                                                                                      | Notes                                                                                                            |
| ------------------ | -------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------- |
| `tagName`          | PDF: file name without extension. Images: `Upload 15/11/2026 14:30` (in the user's language) | an existing tag (autocomplete) can be chosen or a new one created; if the name already exists that tag is used   |
| `extraTagIds`      | `[]`                                                                                         | other tags to assign to all slides                                                                               |
| `slideNamePattern` | PDF: `{name} — p. {page}`. Images: `{filename}`                                              | placeholders: `{name}` (import name), `{filename}` (without extension), `{page}`, `{index}` (1, 2, 3…), `{date}` |
| `durationMs`       | `10000`                                                                                      | default duration of the created slides                                                                           |
| `fit`              | PDF: `contain`. Images: `cover`                                                              |                                                                                                                  |
| `background`       | PDF: `#ffffff`. Images: `#000000`                                                            | visible with `contain`                                                                                           |
| `channelId`        | —                                                                                            | ⏭ M3 (with channels). If set, the slides are added to the channel in import order                                |
| `channelPosition`  | `end`                                                                                        | ⏭ M3. `start` \| `end`                                                                                           |

PDF only:

| Option                        | Default       | Notes                                                                                                   |
| ----------------------------- | ------------- | ------------------------------------------------------------------------------------------------------- |
| `pages`                       | all           | ranges like `1-5, 8, 10-12`                                                                             |
| `targetWidth`, `targetHeight` | `1920 × 1080` | box each page is fitted into; presets: Full HD landscape/portrait, 4K, resolution of an existing screen |
| `quality`                     | `standard`    | `standard` = the page fills the box; high (`alta`) = 2× (for 4K screens or small text)                  |

## Processing

### PDF

- Rendering with **`pdfjs-dist`** (Node build) on **`@napi-rs/canvas`**: both without system dependencies and with permissive licenses. The resulting image is converted by `sharp` to WebP (quality 90) and saved as media.
- Each page's scale is computed so that the page fits the `targetWidth × targetHeight` box (× 2 with high quality), keeping the aspect ratio: landscape and portrait pages in the same PDF are handled correctly.
- Runs in a **worker thread** so as not to block the server; one import at a time, pages in sequence (page by page, so memory stays low even with large PDFs).
- Password-protected or corrupted PDFs → `failed` import with a clear message.
- Limits: `MAX_UPLOAD_MB` for the file, at most 300 pages (`IMPORT_MAX_PDF_PAGES` variable).

### Images

- Formats as for media (JPEG, PNG, WebP, GIF, SVG). ⏭ Phase 2: videos too, becoming `video` slides with `playUntilEnd`.
- Order: file name in **natural order** (`img2` before `img10`), so the order in the channel is controlled by renaming the files. The user can also reorder the previews before starting.
- Images with EXIF rotation metadata are straightened.
- If an identical image (same checksum) already exists, the media is reused, but the slide is still created.
- Limit: 500 files per import.

### Errors

- A file or page that fails doesn't block the others: the error is recorded in `imports.errors` and the import ends as `completed_with_errors`.
- **Cancellation**: stops after the item in progress; slides and media already created remain (they can be deleted in bulk by filtering by tag).
- If the server restarts during processing, on startup the import resumes from the first item not yet processed.

## Interface

### Start

In the slide library the **"Import"** button (next to "New slide") opens a window with two tabs, **PDF** and **Images**:

1. **Files**: drop area. For the PDF it shows name, size and number of pages (read in the browser with pdf.js); for images a reorderable grid of previews, with the option to remove single files.
2. **Options**: tag (prefilled), extra tags, slide name with a preview of the result ("Price list — p. 1"), duration, fit and background, add to channel; for the PDF also pages and resolution.
3. **Progress**: first the per-file upload bar, then the processing one ("Page 12 of 40"). "Cancel" and "Continue in background" buttons.
   Files are uploaded one per request (3 in parallel) with per-file progress; a rejected file (e.g. not an image) doesn't block the others.
4. **Summary**: "40 slides created with tag _Price list_", any errors, and the **"View slides"** (opens the library filtered by that tag) and **"Open channel"** (if chosen) buttons.

### History

**Content › Imports** page: paginated, filterable list (type, status) with name, tag, number of slides created, errors, author, date. From the detail: list of the created slides, errors, "View slides" and "Delete import" (with the option "also delete the created slides and media").
