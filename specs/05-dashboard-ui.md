# 05 — Dashboard UI

The look follows Start Bootstrap's **SB Admin 2** theme (Bootstrap 4, MIT): vertical sidebar with a blue gradient, white topbar, content on a light gray background, cards with a soft shadow, Nunito font. We recreate it with **Tailwind CSS v4**, without Bootstrap or jQuery, using our own React components.

Reference: <https://startbootstrap.com/theme/sb-admin-2> — sources <https://github.com/StartBootstrap/startbootstrap-sb-admin-2>.

The interface is available in English and Italian (see [decision 6](README.md#decisions-taken) and [01](01-architecture.md#internationalization)): the language is chosen per user in the profile.

## Design tokens

Defined in `client/src/ui/theme.css` with `@theme`, so they become Tailwind classes (`bg-primary`, `text-gray-800`, ...).

### Colors

| Token          | Value     | Use                                   |
| -------------- | --------- | ------------------------------------- |
| `primary`      | `#4e73df` | main color, links, buttons, sidebar   |
| `primary-dark` | `#224abe` | end of the sidebar gradient, hover    |
| `secondary`    | `#858796` | secondary text, neutral buttons       |
| `success`      | `#1cc88a` | online status, confirmations          |
| `info`         | `#36b9cc` | information, "Save" button            |
| `warning`      | `#f6c23e` | warnings                              |
| `danger`       | `#e74a3b` | errors, deletions, offline status     |
| `light`        | `#f8f9fc` |                                       |
| `dark`         | `#5a5c69` |                                       |
| `gray-100`     | `#f8f9fc` | content area background, card headers |
| `gray-200`     | `#eaecf4` |                                       |
| `gray-300`     | `#dddfeb` |                                       |
| `gray-400`     | `#d1d3e2` | input borders                         |
| `gray-500`     | `#b7b9cc` |                                       |
| `gray-600`     | `#858796` | body text                             |
| `gray-700`     | `#6e707e` |                                       |
| `gray-800`     | `#5a5c69` | headings                              |
| `gray-900`     | `#3a3b45` |                                       |
| `border`       | `#e3e6f0` | borders of cards, tables, dividers    |

### Typography

- Font: **Nunito** (weights 300, 400, 600, 700, 800, 900) via `@fontsource/nunito`, with a system-ui fallback.
- Base text 1rem, color `gray-600`; headings `gray-800`.
- Page title: `text-[1.75rem]` (h3), weight 400, `text-gray-800`, `mb-4`.
- Small uppercase labels: `text-xs` (0.7rem), weight 800, uppercase, `tracking-wide`.

### Shapes and shadows

- Radius: `0.35rem` for cards, buttons, inputs (`--radius-default`).
- Card shadow: `0 .15rem 1.75rem 0 rgba(58,59,69,.15)` (`shadow-card`).
- Small shadow: `0 .125rem .25rem 0 rgba(58,59,69,.2)` (`shadow-sm`).

### Icons

**Lucide** via `lucide-react` (per-icon imports, tree-shaking). Sizes: 16px in sidebar links and buttons, 32px in `StatCard`s, 48px in empty states; `strokeWidth` 2 (2.5 in `StatCard`s to come closer to the weight of the theme's solid icons).

## Layout

```
┌────────────┬───────────────────────────────────────────────────┐
│  SIDEBAR   │ TOPBAR (white, h 4.375rem, shadow)                │
│  14rem     │  [☰]                    [🔔] │ User Name (avatar)  │
│  primary   ├───────────────────────────────────────────────────┤
│  gradient  │ CONTENT (bg gray-100, padding 1.5rem)             │
│            │  Page title                       [Action]        │
│  ◆ LOGO    │  ┌──────────┐┌──────────┐┌──────────┐┌──────────┐ │
│  ───────   │  │stat card ││stat card ││stat card ││stat card │ │
│  Dashboard │  └──────────┘└──────────┘└──────────┘└──────────┘ │
│  ───────   │  ┌──────────────────────────────────────────────┐ │
│  CONTENT   │  │ Card                                         │ │
│  Slides    │  └──────────────────────────────────────────────┘ │
│  Channels  ├───────────────────────────────────────────────────┤
│  Media     │ FOOTER (white) — LookAtMe-DS © 2026               │
│  ...  (‹)  │                                                   │
└────────────┴───────────────────────────────────────────────────┘
```

### Sidebar

- Width 14rem; collapsed to 6.5rem (icons only, small label below) with the round `‹` button at the bottom; on mobile (< 768px) it starts collapsed and can be hidden entirely. State saved in `localStorage`.
- Background: `linear-gradient(180deg, #4e73df 10%, #224abe 100%)`.
- **Brand**: height 4.375rem, icon + "LOOKATME-DS" in uppercase, weight 800, `tracking-[.05rem]`.
- **Dividers**: `border-white/15` line, margin `0 1rem 1rem`.
- **Section headings**: `text-[.65rem]`, weight 800, uppercase, `text-white/40`, horizontal padding 1rem.
- **Links**: padding `1rem`, text `text-white/80` 0.85rem, icon `text-white/30` with fixed width; hover → white text and icon; active → white text, weight 700, white icon.
- Items with a submenu open a white panel (`bg-white rounded py-2`) with `text-gray-900` items and a gray uppercase heading.

Menu items:

```
Dashboard
─────────────
MANAGEMENT
  Screens
  Scheduling
─────────────
CONTENT
  Channels
  Slides
  Tags
  Media
  Imports
─────────────
ADMINISTRATION   (admin only)
  Users
  Settings
  Activity log
```

### Topbar

- White, height 4.375rem, `shadow-card`, bottom margin 1.5rem.
- On the left: hamburger button (mobile only) and a rounded global search with a `primary` button (⏭ Phase 2 for the search).
- On the right: notification bell (e.g. "Screen X offline for 10 minutes", import completed) with a `danger` badge; notifications arrive via WebSocket and last for the browser session (they are not stored), vertical divider, user name (`text-gray-600 small`) and a 2rem round avatar (initials on a `primary` background). User menu: Profile, Settings (admin), Activity log (admin), divider, Sign out (opens a confirmation modal, as in the theme).

### Footer

White, centered `text-xs`/small `gray-600` text: "LookAtMe-DS © 2026".

### "Back to top" button

A fixed 2.75rem square at the bottom right, `bg-gray-800/50`, visible after 100px of scrolling.

## Design system components (`client/src/ui/`)

| Component                                           | Specification                                                                                                                                                                                                                                                   |
| --------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `Card`                                              | `bg-white border border-border rounded shadow-card mb-6`; `CardHeader` with `bg-gray-100 border-b py-3 px-5` and a `text-primary font-bold` title (h6); actions slot on the right (e.g. a dropdown with `⋮`). `CardBody` padding 1.25rem.                       |
| `StatCard`                                          | Card with a 0.25rem thick colored left border (`border-l-4 border-l-primary`/`success`/`info`/`warning`), `text-xs font-bold uppercase` label in that color, `text-xl font-bold text-gray-800` value, large `text-gray-300` icon on the right.                  |
| `Button`                                            | Variants: `primary`, `secondary`, `success`, `info`, `warning`, `danger`, `light`, `link`; sizes `sm`, `md`, `lg`; shapes `circle` and `pill`. **icon-split** variant: icon in a darker box (`bg-black/15`) on the left and text on the right, as in the theme. |
| `Input`, `Select`, `Textarea`, `Checkbox`, `Switch` | `gray-400` border, focus with a `primary/25` ring and `#bac8f3` border; label above; error message `text-danger text-sm`.                                                                                                                                       |
| `Table`                                             | Bordered, `text-gray-800 font-bold` headers, rows with a light hover. Works with server-side data through `DataList` (below).                                                                                                                                   |
| `DataList`                                          | The standard container of **every** list (table or card grid), see [Lists](#lists).                                                                                                                                                                             |
| `BulkActionBar`                                     | Bar that appears when items are selected: count, "Select all N results", actions, "Clear selection".                                                                                                                                                            |
| `TagInput`                                          | Field with tag autocomplete, on-the-fly creation, removable badges.                                                                                                                                                                                             |
| `TagBadge`                                          | Badge in the tag's color; clickable to filter.                                                                                                                                                                                                                  |
| `Dropzone`                                          | File drop area with a list, previews and per-file progress bars.                                                                                                                                                                                                |
| `Badge`                                             | Colored pill (e.g. screen status, slide type).                                                                                                                                                                                                                  |
| `Alert`                                             | Light background in the color + border + dark text.                                                                                                                                                                                                             |
| `Modal`                                             | Dark overlay, rounded white window, header with title and ×, footer with buttons on the right.                                                                                                                                                                  |
| `Dropdown`                                          | White menu with a shadow, small gray uppercase headings, dividers.                                                                                                                                                                                              |
| `Toast`                                             | Bottom-right notifications for operation outcomes.                                                                                                                                                                                                              |
| `Progress`                                          | Thin colored bar (space used, uploads).                                                                                                                                                                                                                         |
| `EmptyState`                                        | Large gray icon, text and main button.                                                                                                                                                                                                                          |
| `ConfirmDialog`                                     | For deletions, with the list of usages if the entity is in use.                                                                                                                                                                                                 |
| `PageHeading`                                       | h3 title on the left + actions on the right (e.g. a "New channel" button).                                                                                                                                                                                      |

## Lists

**All** dashboard lists (slides, tags, media, imports, channels, screens, schedules, users, activity log) use `DataList` and are paginated, searchable, filterable and sortable **server-side** (parameters in [03](03-server-api.md#lists-pagination-search-filters-sorting)). The only exception: a channel's items, which are reordered by dragging (see [07](07-channels.md#channel-items)).

```
┌ Card ─────────────────────────────────────────────────────────────────┐
│ [🔍 Search…       ] [Type ▾] [Tag ▾] [More filters ▾]  ▦/☰     [+ New] │
│ Active filters: (Tag: Price list ×) (Type: Image ×)    Clear filters   │
├───────────────────────────────────────────────────────────────────────┤
│ ☑ 24 selected · Select all 132 results             [Actions ▾]  ×     │
├───────────────────────────────────────────────────────────────────────┤
│ ☐ │ Name ▲            │ Type     │ Tags          │ Updated ▼    │  ⋮   │
│ ☐ │ Price list — p. 1 │ Image    │ (Price list)  │ 15/11 14:30  │  ⋮   │
│ … │                                                                    │
├───────────────────────────────────────────────────────────────────────┤
│ Show [25 ▾] per page          1–25 of 132       « ‹ 1 2 3 4 5 6 › »    │
└───────────────────────────────────────────────────────────────────────┘
```

- **Search**: a single field with a 300 ms delay.
- **Filters**: dropdown menus for the main filters, "More filters" for the secondary ones (dates, author…); active filters appear as removable chips; "Clear filters".
- **Sorting**: click on the column header (asc → desc → default); in grid views a "Sort by" menu.
- **Pagination**: 10/25/50/100 per page (choice remembered per list in `localStorage`), navigation with first/previous/numbers/next/last, "1–25 of 132".
- **State in the URL**: search, filters, sorting and page are in the query string (`/admin/slides?tags=3&sort=updatedAt&order=desc&page=2`), so a filtered view can be shared and bookmarked, and the Back button works.
- **Selection and bulk actions** where provided (slides, tags, media, channels, screens, schedules): a checkbox per row, Shift+click for ranges, a header checkbox for the page, then "Select all N results" (selection by filter). The actions available for each list are in [03](03-server-api.md).
- States: skeleton while loading (keeping the previous data while changing page), empty state ("No slides" with a create button) distinct from "No results for these filters" (with "Clear filters").

## Pages

### Login, Initial setup, Mandatory password change

Like the theme's login page: full-page `bg-gradient-primary` background, centered card with a large shadow; left column with an image/illustration (hidden on mobile), right column with the title "Welcome back!" (`text-gray-900 h4`), pill-shaped inputs (`rounded-full`, generous padding, `text-sm`), "Remember me" checkbox, full-width pill `primary` button.

### Dashboard

- 4 `StatCard`s: Screens online (x/y, success), Channels (primary), Slides (info), Media space (warning, with a bar).
- "Screen status" card: table with name, location, status (green/red dot), channel on air, current slide, last contact; updated in real time via WebSocket.
- "Upcoming schedule changes" card (next 24 hours).
- "Recent changes" card (from the activity log, admin only).

### Screens

- **List**: table or card grid with a live thumbnail preview (scaled player iframe), status, current channel; actions: edit, open player, copy URL, identify, reload.
- **Detail/edit**: form (name, slug, location, resolution, orientation, default channel); "Public URL" card with copy and QR code; live preview; "Schedule" card with a mini calendar; "Diagnostics" card (user agent, actual resolution, player version, latest errors).

### Scheduling

- Weekly calendar view for a selected screen (day columns, hour rows), colored blocks per channel; the highest priority wins visually; clicking an empty slot creates a rule.
- Rule list with a form: channel, days (Mon–Sun toggles), start/end time, start/end date, priority, enabled.

### Channels

- **List**: table with name, layout (badge), number of slides, screens using it.
- **Edit**: two columns. On the left the list of slides with thumbnails, draggable to reorder (dnd-kit), with a duration field per row, enable/disable, validity window; above the list the "Duration" field with **"Apply to all"** / "Apply to selected" and the search; below, the total loop duration (see [07](07-channels.md#durations)). An "Add slides" button that opens a modal with the library (with the same filters, tags included, and multiple selection: "Add all slides with tag X"). On the right the "Display" card (layout and options) and the live **preview** using the player's renderer.

### Slides

- **Library**: grid (thumbnails) or table view, side panel of tags with counts, filters by type, tags (any/all), "untagged", import, channel, "unused"; bulk actions (see [08](08-slides.md#bulk-actions)). **"New slide"** (type choice) and **"Import"** (PDF or images in bulk, see [13](13-imports.md)) buttons.
- **Edit**: type-specific form (see [08](08-slides.md)) with a tags field + preview. Compositions open the full-page editor (see [09](09-composition-editor.md)).

### Tags

List with name, color, number of slides (click = filtered library); inline rename and color, merge, delete, bulk actions.

### Imports

History of imports with status and realtime progress; detail with errors and created slides (see [13](13-imports.md#interface)).

### Media

- Thumbnail grid, drop area for multiple uploads with a per-file progress bar; detail with metadata, rename, "used in", delete; bulk deletion of unused media.

### Users, Settings, Activity log, Profile

The profile contains the user's language; the Settings page (admin) contains site name, time zone and the **screen language** used by the players and by the operator pages.

Standard table/form pages using the components above.

## General behavior

- Every page with data shows a loading skeleton, an empty state and an error state.
- Unsaved changes in forms show a warning before leaving the page.
- Responsive: usable from a tablet; on a phone the main pages work, the composition editor does not (dedicated message).
- Accessibility: keyboard navigation, visible focus, `aria-label` on icon-only buttons, AA contrast on text.
- ⏭ Phase 2: dark theme.
