# 10 — Widgets

A widget is a React component that draws dynamic content (clock, weather, news, ...) inside a slide or a composition layer.

## Widget registry

A widget's definition is split between `shared/` (what the server needs too) and the client (what draws it):

```ts
// shared/src/widgets.ts — validated by the server, used to generate the form
WIDGET_SCHEMAS: Record<WidgetId, ZodObject>; // props with defaults and `.meta()` metadata
WIDGET_LABELS: Record<WidgetId, { name: string; description: string }>;
widgetConfigSchema; // { widget: WidgetId, props } — union discriminated on `widget`
widgetDataSource(config): DataSourceRef | null; // { source: "weather" | "feed" | "wordpress", params }

// client/src/render/widgets/registry.ts
interface WidgetDefinition<W extends WidgetId> {
  icon: LucideIcon;
  Component: React.ComponentType<{ props: WidgetProps<W>; active: boolean }>;
  expand?: (props: WidgetProps<W>, data: unknown) => WidgetProps<W>[] | null; // several slides in the slideshow
}
```

Everything else reaches the widget through context, not props:

- `useRenderEnv()` → `{ now, timezone }`: the time (on the player, the server's) and the global time zone;
- `useWidgetData(ref)` → the source's latest data (`{ data, fetchedAt, error }`), `undefined` until it arrives;
- `useBoxSize()` → the box size in px of the reference canvas (CSS scales don't count);
- `useTicker(ms, active)` → the time, updated at aligned intervals (clocks, countdowns).

Rules:

- Widgets adapt to their box: the text size is computed from width and height (`fitFont`), multiplied by the `scale` prop. In vertical boxes the WordPress post with a side image moves it to the top.
- `active = false`: the slide is not visible, the widget suspends timers and animations (e.g. the ticker stops).
- A widget is "ready" as soon as it mounts (data may arrive later): it shows a discreet message ("Loading…", "Weather not available") until data is there.
- No widget makes direct calls to external services or periodic requests: the server fetches the data (see [03](03-server-api.md#widget-data)).
  - On the **player** data arrives via WebSocket (`widget:data`) and stays in memory even without a network; an error doesn't wipe the previous data.
  - In the **dashboard** (previews, editor) `RestWidgetDataProvider` fetches it from `/api/widgets/data/:source`, at most once every 5 minutes per source.
- **Expansion**: if a widget defines `expand`, the slideshow renderer replaces the item with one slide per result (e.g. one post per slide), with the original item's duration. Expanded items have negative virtual ids (`-(id*1000 + i + 1)`); towards the outside (screen status, errors) the real ids are reported. When new data arrives the sequence is recomputed. See [07](07-channels.md#expanding-slides).

### Properties form

The dashboard form is generated from `z.toJSONSchema(WIDGET_SCHEMAS[id], { io: "input" })`, which keeps the metadata:

| Metadata             | Effect                                                                                      |
| -------------------- | ------------------------------------------------------------------------------------------- |
| `title`              | field label                                                                                 |
| `description`        | hint below the field                                                                        |
| `options`            | labels for the values of an enum (select) or of an array of enums (checkboxes)              |
| `group: "Stile"`     | the field goes into the collapsible "Style" section                                         |
| `showIf`             | the field is shown only if another field has one of the given values                        |
| `ui: "color"`        | color picker; `colorOrTransparent` adds "Transparent"                                       |
| `ui: "textarea"`     | multi-line text                                                                             |
| `ui: "timezone"`     | list of time zones, empty = global time zone                                                |
| `ui: "datetime"`     | date and time in the global time zone, saved as an ISO instant                              |
| `ui: "location"`     | location search (`/api/widgets/geocode`), saves name and coordinates                        |
| `ui: "wpCategories"` | categories of the given WordPress site (`/api/widgets/wordpress/categories`), as checkboxes |
| `ui: "url"`          | address field                                                                               |
| `ui: "scale"`        | percentage slider                                                                           |
| `ui: "hidden"`       | not shown (e.g. `postIndex`, used by expansion)                                             |

Other types become: boolean → switch, number → numeric field with min/max, string → text field. Server errors (`config.props.<field>`) appear on the field.

## Common style properties

All widgets accept, in addition to their own:

| Prop         | Default                                     |
| ------------ | ------------------------------------------- |
| `fontFamily` | `Nunito`                                    |
| `color`      | `#ffffff`                                   |
| `background` | `transparent`                               |
| `align`      | `center`                                    |
| `scale`      | `1` (multiplier of the automatic text size) |

## First widgets

### Clock (`clock`)

| Prop         | Type                              | Default                                                          |
| ------------ | --------------------------------- | ---------------------------------------------------------------- |
| `style`      | `digital` \| `analog`             | `digital`                                                        |
| `format`     | `HH:mm` \| `HH:mm:ss` \| `h:mm a` | `HH:mm`                                                          |
| `showDate`   | boolean                           | `true`                                                           |
| `dateFormat` | string                            | `EEEE d MMMM` (e.g. "sabato 15 novembre")                        |
| `timezone`   | string \| null                    | null = global time zone; a different value is for "world clocks" |

### Date (`date`)

The date only, with a configurable format; useful in compositions.

### Text (`text`)

Plain multi-line text (bold, vertical position) with a **ticker** option: continuous horizontal scrolling at a configurable speed (px/s). The size adapts to the box so that all the text is visible. For formatted text (bold, italic, links, lists) use a **text** layer in a composition (see [09](09-composition-editor.md)). ⏭ Phase 2: the same editor for the widget too.

### Weather (`weather`)

Data from **Open-Meteo** (free, no API key) through the server's `weather` source.

| Prop       | Type                                                 | Default                  |
| ---------- | ---------------------------------------------------- | ------------------------ |
| `location` | `{ name, lat, lon }`                                 | from the global settings |
| `units`    | `metric` \| `imperial`                               | `metric`                 |
| `view`     | `current` \| `today` \| `forecast-3` \| `forecast-5` | `current`                |
| `showIcon` | boolean                                              | `true`                   |

Location choice in the form uses Open-Meteo geocoding (through the server).

### News / RSS (`feed`)

Data from the server's `feed` source.

| Prop        | Type                           | Default                |
| ----------- | ------------------------------ | ---------------------- |
| `url`       | string                         | —                      |
| `mode`      | `list` \| `ticker` \| `rotate` | `list`                 |
| `maxItems`  | number                         | `5`                    |
| `showImage` | boolean                        | `true`                 |
| `showDate`  | boolean                        | `false`                |
| `rotateMs`  | number                         | `8000` (`rotate` mode) |

### WordPress (`wordpress`)

Shows the latest N posts of a WordPress site using its public REST API (`/wp-json/wp/v2/posts?_embed`), through the server's `wordpress` source.

**Data normalized by the server** (the same for all modes):

```jsonc
{
  "site": { "name": "Company blog", "url": "https://example.com" },
  "posts": [
    {
      "id": 812,
      "title": "New headquarters opened", // HTML entities decoded
      "excerpt": "Plain text of the excerpt…", // HTML stripped
      "content": "Plain text of the content…", // HTML stripped, truncated to 3000 characters
      "date": "2026-11-12T09:30:00Z",
      "author": "Mario Rossi",
      "categories": ["News"],
      "link": "https://example.com/2026/11/new-headquarters",
      "image": {
        // featured image, null if missing
        "url": "https://example.com/wp-content/uploads/…-1536x1024.jpg",
        "width": 1536,
        "height": 1024,
        "alt": "…",
        "sizes": { "medium": "…", "large": "…", "full": "…" },
      },
    },
  ],
}
```

Images are loaded by the player directly from the WordPress site, choosing the size that best fits the box among those available. ⏭ Phase 2: local copy of the images on the server, for screens without internet access.

**Common properties**:

| Prop             | Type                           | Default | Notes                                               |
| ---------------- | ------------------------------ | ------- | --------------------------------------------------- |
| `siteUrl`        | string                         | —       | site URL; the form checks that the REST API answers |
| `count`          | number                         | `5`     | 1–20                                                |
| `categories`     | id[]                           | all     | chosen from a list loaded from the site             |
| `tags`           | id[]                           | all     |                                                     |
| `search`         | string                         | —       |                                                     |
| `mode`           | `list` \| `article` \| `image` | `list`  |                                                     |
| `refreshMinutes` | number                         | `10`    | minimum 5                                           |
| `showQr`         | boolean                        | `false` | QR code with the link to the post                   |

**`list` mode** — list of posts with a preview:

- each row: thumbnail image on the left, title, date and (optionally) excerpt;
- props: `layout: rows | cards` (rows or cards in a grid), `showExcerpt`, `excerptLines` (default 2), `showDate`, `showImage`, `title` (optional heading, e.g. "Latest news");
- if the posts don't fit in the box, those that fit are shown.

**`article` mode** — one post per slide, with text and image:

- props: `imagePosition: left | right | top | background` (background = blurred, darkened image behind the text), `imageRatio` (default 50%), `textSource: excerpt | content`, `maxLines`, `showDate`, `showAuthor`, `showCategories`;
- the text adapts to the box size and is truncated with an ellipsis if too long.

**`image` mode** — the featured image full screen:

- props: `fit: cover | contain`, `showTitle` (title overlaid on a dark gradient at the bottom), `showDate`, `kenBurns`;
- posts without a featured image are skipped, or shown as in `article` mode (prop `fallback: skip | article`).

**Several posts**: in `article` and `image` modes, in a slideshow channel the widget **expands** (one post = one slide, with the channel's duration and transition); elsewhere it cycles through the posts inside itself every `rotateMs` (default 8000) with a crossfade.

Limits: works only with WordPress sites that have the public REST API enabled (WordPress default). ⏭ Phase 2: authentication with an application password for private content, support for custom post types.

### Countdown (`countdown`)

| Prop        | Type                                        | Default                       |
| ----------- | ------------------------------------------- | ----------------------------- |
| `target`    | ISO date/time                               | —                             |
| `label`     | string                                      | —                             |
| `units`     | array of `days`/`hours`/`minutes`/`seconds` | all                           |
| `afterText` | string                                      | text shown after the deadline |

### Call number (`counter`)

A counter's number (and/or the call history), updated in real time when an operator calls the next one. See [14](14-counters.md#call-number-widget-counter).

### QR code (`qrcode`)

| Prop                       | Type   | Default      |
| -------------------------- | ------ | ------------ |
| `value`                    | string | —            |
| `foreground`, `background` | color  | black, white |
| `caption`                  | string | —            |

## ⏭ Phase 2 — ideas

- Calendar/events from an iCal feed.
- Table from Google Sheets/public CSV.
- Counter / KPI from a JSON endpoint with a value path.
- YouTube embed.
- Image gallery from a media folder or a tag.
- Custom widgets loaded as external packages.
