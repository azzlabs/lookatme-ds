# 08 — Slides

A slide is the unit of content. It has a **type** and a JSON **config** whose structure depends on the type (discriminated zod schema in `shared/`). Every slide also has a name, tags and a default duration.

## Types

### `image`

```jsonc
{
  "mediaId": 9,
  "fit": "cover", // cover | contain | fill | none
  "position": "center", // CSS position (e.g. "center", "top left") when fit = cover/none
  "background": "#000000", // visible with contain
}
```

### `video`

```jsonc
{
  "mediaId": 12,
  "fit": "cover",
  "muted": true,
  "loop": false, // if the slide's duration exceeds the video's
  "playUntilEnd": true, // the slide's duration is the video's
  "startAtMs": 0, // ⏭ Phase 2: start/end trimming
  "endAtMs": null,
}
```

The player preloads the video (`preload="auto"`) before the slide enters; it starts at the beginning of the entering transition.

### `widget`

```jsonc
{
  "widget": "clock", // id in the widget registry
  "props": { "format": "HH:mm", "showSeconds": false },
  "background": "transparent",
}
```

See [10](10-widgets.md) for the available widgets and their props.

### `frame`

An external web page in an `<iframe>`.

```jsonc
{
  "url": "https://example.com/dashboard",
  "refreshIntervalSec": 0, // 0 = never; otherwise reloads the iframe periodically
  "zoom": 1, // content scale (e.g. 0.75 to show more content)
  "transparent": false, // transparent background (needs a page with a transparent background)
  "allowScripts": true,
  "preloadMs": 3000, // mounts the iframe ahead of time before the slide enters
}
```

Limits to show in the UI: many sites prevent embedding in an iframe (`X-Frame-Options`, `frame-ancestors`); in that case the page stays blank. The form has a "Check" button that asks the server whether the URL allows it (`/api/widgets/check-frame`: checks `X-Frame-Options` and `frame-ancestors`, with the same anti-SSRF protections as widget sources).

Sandbox: `sandbox="allow-scripts allow-same-origin allow-forms"`, configurable; never `allow-top-navigation`.

### `composition`

A canvas with several freely positioned layers. See [09](09-composition-editor.md) for the editor.

```jsonc
{
  "canvas": {
    "width": 1920,
    "height": 1080,
    "background": { "color": "#000000", "mediaId": 9, "fit": "cover" },
  },
  "layers": [
    {
      "id": "l1", // stable local id (nanoid)
      "name": "Sales dashboard",
      "x": 5,
      "y": 10,
      "w": 60,
      "h": 80, // as a percentage of the canvas
      "rotation": 0, // degrees
      "opacity": 1,
      "zIndex": 1,
      "radius": 12, // px on the reference canvas
      "shadow": false,
      "hidden": false,
      "locked": false,
      "content": { "type": "frame", "url": "https://…", "transparent": true },
    },
    {
      "id": "l2",
      "x": 70,
      "y": 5,
      "w": 25,
      "h": 20,
      "zIndex": 2,
      "content": { "type": "widget", "widget": "clock", "props": {} },
    },
    {
      "id": "l3",
      "x": 70,
      "y": 30,
      "w": 25,
      "h": 60,
      "zIndex": 3,
      "content": { "type": "slide", "slideId": 21 },
    },
  ],
}
```

A layer's `content` can be:

| `type`   | Content                                                                                                                                                                           |
| -------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `image`  | same config as the `image` slide                                                                                                                                                  |
| `video`  | same config as the `video` slide                                                                                                                                                  |
| `widget` | same config as the `widget` slide                                                                                                                                                 |
| `frame`  | same config as the `frame` slide                                                                                                                                                  |
| `text`   | formatted text: `{ html, fontFamily, fontSize, color, align, verticalAlign, padding, background }` (sanitized subset of HTML: bold, italic, underline, links, line breaks, lists) |
| `shape`  | `{ shape: "rect" \| "ellipse", fill, stroke, strokeWidth }`                                                                                                                       |
| `slide`  | reference to another existing slide (`slideId`), drawn inside the box                                                                                                             |

Coordinates as **percentages** make the composition resolution-independent; the canvas still has a reference resolution (px sizes of fonts, borders and radii refer to it and scale together with the canvas).

Rules:

- Slides included with `type: "slide"` are recorded in `slide_refs`; no cycles; maximum depth 3 (counting both the levels above and those below the saved slide). Errors point to the layer: `config.layers.<i>.content.slideId`.
- The text of `text` layers is **rebuilt** by the server on save (and again by the client before drawing it) with a DOM-free sanitizer in `shared/` (`sanitizeHtml`): only `b, i, u, s, a, br, p, div, ul, ol, li` are allowed, no attributes except http(s)/mailto `href`; everything else becomes text or is dropped (`script`, `style`, …).
- Layer widgets are validated with the widget's schema (errors in `config.layers.<i>.content.props.<field>`); media with the right type (`config.layers.<i>.content.mediaId`, `config.canvas.background.mediaId`).
- In layers videos don't decide the duration: `playUntilEnd` is ignored and `loop` applies (on by default for new layers).
- If an included slide is a video with `playUntilEnd`, the composition's duration does **not** change (the composition's own applies).
- An included slide of type `composition` is scaled into the box keeping its canvas's aspect ratio.

## Duration

- `default_duration_ms` on the slide (default 10 s).
- Can be overridden per channel item (see [07](07-channels.md#durations)).
- For videos with `playUntilEnd` the video's duration applies.

## Tags

- Each slide can have any number of tags (`tags` and `slide_tags` tables).
- Tags are assigned: in the slide form (autocomplete field that creates the tag if it doesn't exist), with bulk actions, and automatically by [imports](13-imports.md).
- In the library tags appear as colored badges on the cards, and in a side panel with the number of slides per tag: click on a tag = filter.
- Filter by several tags with **"at least one"** (`any`) or **"all"** (`all`) mode; "untagged" filter.
- **Tag management** (Content › Tags page): paginated list with name, color, number of slides; rename, change color, merge into another tag, delete (also in bulk).

## Bulk actions

In the slide library (grid view and table view) each slide has a selection checkbox.

### Selection

- Click on the checkbox; **Shift+click** selects the range; header checkbox = the whole page.
- After selecting the page the link **"Select all 132 results"** appears: the selection becomes "all those matching the current filters" (including those on other pages), with the option to exclude single items.
- The typical flow: filter by tag → "select all" → action.
- The selection stays valid when changing page; it is cleared when the filters change (with a warning).

### Action bar

When at least one item is selected a bar appears above the list ("24 slides selected") with:

| Action               | Details                                                                                                  |
| -------------------- | -------------------------------------------------------------------------------------------------------- |
| Add tags             | choice of existing or new tags                                                                           |
| Remove tags          | shows only the tags present in the selection                                                             |
| Replace tags         |                                                                                                          |
| Add to channel       | choice of channel, at the start or at the end, optional duration                                         |
| Remove from channel  | from a chosen channel or from all of them                                                                |
| Set default duration | in seconds                                                                                               |
| Change display       | fit, background, position (images and videos only)                                                       |
| Duplicate            |                                                                                                          |
| Delete               | with confirmation; if some slides are in use shows how many and offers "remove from channels and delete" |

Destructive actions ask for confirmation stating the number of items. At the end a toast reports the result ("22 slides updated, 2 skipped") with details of the skipped ones.

## Thumbnail

- `image`/`video`: the media's thumbnail.
- `widget`: the widget's icon and name on its background and text colors.
- `frame`: the preview image the site declares for sharing (`og:image`, `twitter:image`), downloaded by the server in the background on save (with the anti-SSRF protections) and regenerated when the address changes; without one, the type's icon. A real capture of the iframe is not possible: the browser does not allow reading the content of pages from other domains.
- `composition`: a sketch of the canvas (background, with the thumbnail of the background image, and boxes colored by layer type).
- ⏭ Phase 2: capturing the preview of widgets and compositions (e.g. server-side rendering with a headless browser).

## Renderer

`client/src/render/SlideRenderer.tsx` receives a resolved slide (with media and included slides) and a size, and draws it. It is used by:

- the player (inside `ChannelRenderer`);
- the channel and slide previews in the dashboard;
- the composition editor (in edit mode, with handles over the layers).

Props required by the renderer:

- `active: boolean` — videos start and animated widgets update only when the slide is active;
- `onReady()` — called when the media are loaded, to know when the transition can start;
- `onEnded()` — for videos with `playUntilEnd`;
- `onError(err)`.
