# 07 — Channels

A channel is an **ordered collection of slides** plus the **display metadata** that tells the player how to show them. The same channel can be assigned to several screens.

## Channel items

Each item (`channel_slides`) has:

- the referenced slide (the same slide can appear more than once);
- the position;
- the **duration** (optional: if missing, the slide's default applies);
- enabled/disabled;
- an optional **validity window** (`validFrom`/`validTo`), for temporary content.

A channel's items are **not paginated**, because they are reordered by dragging: there is still a **search/filter** field (by name, type and tag) that highlights or narrows the items shown; with an active filter dragging is disabled and items are reordered with "move to top / to bottom". For channels with many hundreds of slides, rows out of view are neither laid out nor painted (`content-visibility: auto`) and thumbnails load only when needed: dragging stays available across the whole list.

Multiple selection of items (same rules as lists: checkbox, Shift+click, all) with bulk actions: set duration, restore default duration, enable, disable, remove from channel.

## Durations

Each channel item has its own duration, used by the slideshow (and by the grid's `rotate-cells` mode).

- In the item list each row has a **Duration** field in seconds (0.5 s step). If empty, it shows in gray the slide's default duration that will be used.
- At the top of the list there is a single **"Duration"** field with the **"Apply to all"** button: it sets that duration on all items of the channel. If some items are selected, the button becomes **"Apply to selected"**.
- "Include videos that play until the end" checkbox (off by default): when unchecked, videos with `playUntilEnd` keep the video's duration.
- **"Restore defaults"** button: clears the items' durations (they go back to the slide's).
- At the bottom of the list: number of enabled slides and the **total duration of one loop** of the channel.

Video duration: if the video slide has `playUntilEnd: true`, the effective duration is the video's, unless an explicit duration was applied to the item with the checkbox above.

## Expanding slides

Some widgets show a sequence of contents (e.g. the WordPress widget in "post" or "image" mode, see [10](10-widgets.md#wordpress-wordpress)). In a **slideshow** channel these items **expand**: each content becomes a slide of its own in the sequence, with the item's duration and the channel's transition. In other contexts (grid, scroll, composition layer) the widget instead cycles through the contents inside itself.

## Layout

The `layout` field chooses the mode; `layoutOptions` holds the specific options, validated by a zod schema discriminated on `layout`.

### 1. Slideshow

One slide at a time, full screen, with a transition between them.

| Option         | Type    | Default       | Notes                                                                                                                        |
| -------------- | ------- | ------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| `transition`   | enum    | `fade`        | `none`, `fade`, `slide-left`, `slide-right`, `slide-up`, `slide-down`, `zoom-in`, `zoom-out`, `push-left`, `push-up`, `flip` |
| `transitionMs` | number  | `800`         | 0–3000                                                                                                                       |
| `easing`       | enum    | `ease-in-out` | `linear`, `ease`, `ease-in`, `ease-out`, `ease-in-out`                                                                       |
| `order`        | enum    | `sequential`  | `sequential`, `shuffle` (reshuffles on every loop, never repeating the same slide twice in a row)                            |
| `kenBurns`     | boolean | `false`       | slow zoom/pan on image slides                                                                                                |
| `showProgress` | boolean | `false`       | thin progress bar at the bottom                                                                                              |

Each slide's duration is that of the channel item (see [Durations](#durations)).

Difference between `slide-*` and `push-*`: with `slide` the new slide enters over the old one, with `push` the new one pushes the old one out.

A different transition can be set on a single channel item (⏭ Phase 2: `transition` field on `channel_slides`).

Implementation: two overlapping "slots" (current and next); the next one is mounted and preloaded before the transition; animations use only `transform` and `opacity`.

### 2. Scroll

Slides are placed one after another in a strip that scrolls continuously (like a ticker or a departures board).

| Option          | Type   | Default | Notes                                                                                                                                         |
| --------------- | ------ | ------- | --------------------------------------------------------------------------------------------------------------------------------------------- |
| `direction`     | enum   | `up`    | `up`, `down`, `left`, `right`                                                                                                                 |
| `speed`         | number | `60`    | pixels per second (at the reference resolution)                                                                                               |
| `gap`           | number | `0`     | space in pixels between slides                                                                                                                |
| `itemSize`      | enum   | `fit`   | `fit`: each slide takes the full width (vertical scroll) or height (horizontal) keeping its aspect ratio; `fixed`: fixed size in `itemSizePx` |
| `itemSizePx`    | number | `540`   | with `itemSize: fixed`                                                                                                                        |
| `pauseOnEachMs` | number | `0`     | if > 0 scrolling stops for that long when a slide is perfectly framed                                                                         |

- Seamless continuous loop: the strip is repeated as many times as needed to cover the area and starts over when the first copy has left.
- With `itemSize: fit` each slide's length comes from its aspect ratio (media of images and videos, canvas of compositions); for widgets and web pages the screen's is used.
- Item durations are ignored: speed is what counts. With `pauseOnEachMs` each slide stops for that long when its start reaches the start of the area.
- Animation with `requestAnimationFrame` + `translate3d`, without a React re-render per frame.
- Slides are active (videos playing, widgets updating) only while visible (`IntersectionObserver`); videos are always muted and loop.
- The screen status reports the slide at the start of the area; "Next" and "Previous" go to the start of the next or previous slide.

### 3. Grid

Several slides visible at the same time, arranged in a grid.

| Option           | Type   | Default       | Notes                                            |
| ---------------- | ------ | ------------- | ------------------------------------------------ |
| `columns`        | number | `2`           | 1–6                                              |
| `rows`           | number | `2`           | 1–6                                              |
| `gap`            | number | `16`          | px                                               |
| `padding`        | number | `16`          | px                                               |
| `cellBackground` | string | `transparent` | cell color                                       |
| `cellRadius`     | number | `0`           | px                                               |
| `fit`            | enum   | `cover`       | how slides fit the cell: `cover`, `contain`      |
| `overflow`       | enum   | `paginate`    | what to do when there are more slides than cells |
| `pageDurationMs` | number | `15000`       | with `paginate`                                  |
| `transition`     | enum   | `fade`        | transition between pages or within cells         |

`overflow` values:

- **`paginate`**: slides are split into pages of `columns × rows`; pages alternate with the chosen transition every `pageDurationMs`.
- **`rotate-cells`**: each cell rotates independently among its own slides (assigned round-robin: slide _i_ → cell _i mod cells_), each with its own duration; cell changes are staggered.

If there are fewer slides than cells, empty cells keep `cellBackground`.

- `transitionMs` (default 800) is the duration of the transition between pages or within cells.
- `fit` applies to images and videos; compositions keep their canvas's aspect ratio; widgets and web pages fill the cell. Videos are muted and loop.
- With `rotate-cells` the first change of cell _i_ comes after its slide's duration plus a fraction _i/cells_ of it, so changes are not simultaneous.
- The screen status reports the first slide of the page; "Next" and "Previous" change page.
- The WordPress widget does not expand: it cycles through posts inside itself.

> ⏭ Phase 2: irregular grids (cells spanning several rows or columns), defined with a small area editor as for compositions.

## Common options

| Option       | Default   | Notes                                                                                                                        |
| ------------ | --------- | ---------------------------------------------------------------------------------------------------------------------------- |
| `background` | `#000000` | color behind the slides                                                                                                      |
| `overlay`    | `null`    | id of a slide (usually a composition or a widget) always visible over the channel, e.g. logo + clock in a corner (⏭ Phase 2) |

## Preview

The channel editor shows a preview that uses exactly the player's `ChannelRenderer`, at the chosen resolution (16:9, 9:16, 4:3 selector or a specific screen's), with play/pause and next/previous controls and an indicator of the current slide.
