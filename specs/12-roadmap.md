# 12 — Roadmap

Milestones in development order. Each one ends with something usable and tested.

## M0 — Foundations

- npm workspaces monorepo (`server`, `client`, `shared`), TypeScript, ESLint + Prettier, Vitest.
- Fastify server with config from env, logging, uniform error handling, `GET /api/health` health check.
- SQLite + Drizzle, first migration, `db:migrate` and `db:seed` scripts.
- Vite client with the two entries (`index.html`, `play.html`), Tailwind v4 with the SB Admin 2 tokens.
- `dev` script that starts server and client together.

## M1 — Users and dashboard shell

- Initial setup, login/logout, sessions, rate limit, password change.
- SB Admin 2 layout: sidebar (collapsible), topbar with user menu, footer, empty dashboard page.
- Base components: Card, StatCard, Button, Input, Table, Modal, Toast, ConfirmDialog.
- List infrastructure: server helpers for pagination/search/filters/sorting with whitelists, `DataList` with state in the URL, selection and `BulkActionBar`. From here on every new list uses it.
- User management (admin), profile, activity log.

## M2 — Media and simple slides

- Multiple upload, thumbnails with sharp, video metadata with ffprobe if present.
- Media library.
- `image`, `video`, `frame` slides with form and preview.
- `SlideRenderer` for these types.
- Tags (assignment, any/all filters, management page with merge).
- Bulk actions on slides (tags, duration, display, duplicate, delete; adding to a channel comes in M3).
- Imports: bulk images and PDF → slides, with an automatic tag, worker thread and progress via WebSocket.

## M3 — Channels, screens and player (usable MVP)

- Channels with sortable items, per-item duration with "Apply to all", enabling, validity, bulk actions on items.
- "Add to / remove from channel" bulk actions and the "add to channel" option in imports.
- **Slideshow** layout with all transitions.
- Screens: CRUD, public URL with QR code, key regeneration.
- Player: manifest, preloading, scaling/rotation, fullscreen, wake lock, error handling.
- Player/admin WebSocket: hello/welcome with manifest version and clock sync, ping-pong for presence, updates, commands (reload, identify, next, prev), `data:changed` for the dashboard. No polling.
- Dashboard with statistics and screen status.

## M4 — Scheduling

- Rules, shared algorithm with tests (including midnight and DST), local evaluation in the player.
- Weekly calendar and timeline.

## M5 — Widgets

- Widget registry and forms generated from the schemas.
- Clock, date, text/ticker, QR code, countdown.
- Data source manager on the server (cache, refresh only when in use, delivery via `widget:data`) + REST endpoint for previews.
- Weather (Open-Meteo) and RSS feeds.
- **WordPress**: list, post and image modes; expansion into several slides in the slideshow.

## M6 — Composition editor

- Scaled canvas, layers, selection, move/resize/rotate, snapping and guides.
- Properties panel, palette, layer list, undo/redo, shortcuts.
- Text, shape and included-slide layers (with cycle checks).
- Grid tool and presets.

## M7 — Scroll and grid layouts, polishing

- **Scroll** and **grid** layouts (pagination and rotating cells).
- Generated thumbnails for widgets/frames/compositions.
- Service Worker for offline player operation.
- Dockerfile, backup command, installation and kiosk documentation.

## Phase 2 (after v1)

Screen groups, immediate override, per-screen permissions, password recovery via email, 2FA, dark theme, channel overlay, irregular grids, per-item transitions, more widgets.

## Testing strategy

- **shared**: unit tests on zod schemas, on the scheduling algorithm and on data source keys.
- **server**: API integration tests with an in-memory SQLite database (`fastify.inject`), including list parameters, bulk actions (selection by filter, skipped items) and imports with sample PDFs and images; WebSocket protocol tests.
- **client**: tests of critical components (renderer, editor reducer) with Vitest + Testing Library; end-to-end tests with Playwright for login, channel creation and playback on the player (from M3).
