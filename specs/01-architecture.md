# 01 — Architecture

## Goals

- Simple installation: a single Node process, one SQLite file, one folder for media. No mandatory external services.
- A screen must keep showing content even if it loses its connection to the server.
- Changes made in the dashboard must reach the screens within a few seconds, without reloading the page by hand.
- A single renderer: the dashboard (previews, editor) and the player use the same components to draw slides and channels, so the preview is identical to what goes on air.

## Stack

| Area               | Choice                                      | Notes                                                                      |
| ------------------ | ------------------------------------------- | -------------------------------------------------------------------------- |
| Runtime            | Node.js LTS (24.x)                          |                                                                            |
| Language           | TypeScript                                  | server, client and `shared/`                                               |
| HTTP               | Fastify                                     | Official plugins for cookies, multipart, static, websocket, rate limit     |
| Database           | SQLite via `better-sqlite3`                 | WAL mode, foreign keys enabled                                             |
| Queries/migrations | Drizzle ORM + drizzle-kit                   | Typed schema and versioned SQL migrations                                  |
| Validation         | zod                                         | Schemas shared with the client                                             |
| Password hashing   | argon2id (`@node-rs/argon2`)                |                                                                            |
| Images             | `sharp`                                     | Thumbnails and metadata                                                    |
| Video              | `ffprobe`/`ffmpeg` if present on the system | Duration, dimensions and thumbnail; without ffmpeg default values are used |
| PDF                | `pdfjs-dist` + `@napi-rs/canvas`            | Converts pages to images in a worker thread; no system dependencies        |
| WebSocket          | `@fastify/websocket`                        | Realtime channel for player and dashboard                                  |
| Client build       | Vite                                        | Two entries: `index.html` (dashboard) and `play.html` (player)             |
| UI                 | React 19 + Tailwind CSS v4                  | SB Admin 2 theme as `@theme` tokens (see [05](05-dashboard-ui.md))         |
| Icons              | Lucide (`lucide-react`)                     |                                                                            |
| Routing            | React Router                                |                                                                            |
| Remote data        | TanStack Query                              | Cache, invalidation, loading states                                        |
| Forms              | React Hook Form + zod resolver              |                                                                            |
| Drag & drop        | dnd-kit                                     | Ordering slides in channels, layers in the editor                          |
| Dashboard charts   | Recharts                                    | Only for simple statistics                                                 |

## Repository structure

Monorepo with npm workspaces:

```
lookatme-ds/
├── specs/                  # these specifications
├── server/
│   ├── src/
│   │   ├── index.ts        # Fastify bootstrap
│   │   ├── config.ts       # env reading
│   │   ├── db/             # drizzle schema, migrations, seed
│   │   ├── modules/        # one module per domain: auth, users, media, slides, channels, screens, schedules, widgets, player
│   │   │   └── <domain>/   # routes.ts, service.ts, repository.ts
│   │   ├── realtime/       # WebSocket hubs
│   │   └── lib/            # utilities (errors, permissions, file system)
│   └── data/               # (gitignored) database.sqlite, media/, thumbs/, imports/ (temporary files)
├── client/
│   ├── index.html          # dashboard entry
│   ├── play.html           # player entry
│   └── src/
│       ├── admin/          # dashboard pages and components
│       ├── player/         # player app
│       ├── render/         # shared renderer: SlideRenderer, ChannelRenderer, widgets
│       ├── ui/             # design system components (Card, Button, Table, ...)
│       └── lib/            # API client, hooks, utilities
└── shared/                 # zod schemas and types (slide config, channel layouts, manifest, API DTOs)
```

> The `shared/` workspace is a library, not an application: the project stays split into two modules (server and client), both of which import from `shared/`.

## Components and flows

```
┌──────────────┐   REST + session cookie     ┌──────────────────────┐
│  Dashboard   │ ──────────────────────────▶ │                      │
│  (browser)   │ ◀── WS /api/ws/admin ────── │      Node server     │
└──────────────┘   (live screen status)      │  Fastify + SQLite    │
                                             │                      │
┌──────────────┐   GET manifest (key)        │  data/database.sqlite│
│   Player     │ ──────────────────────────▶ │  data/media/*        │
│  (screen)    │ ◀── WS /api/ws/player ───── │                      │
└──────────────┘   (updates, commands)       └──────────────────────┘
```

1. **Content change**: an editor saves a slide → the server works out which screens are affected (slide → channels → screens, also through compositions and schedules) → sends `manifest:updated` on those screens' WebSocket → the player downloads the manifest again and applies it at the end of the current slide.
2. **Player startup**: the device opens `/play/<screenKey>` → downloads the manifest → preloads the media → starts playback → opens the WebSocket. From then on all realtime communication goes through the WebSocket (updates, commands, widget data, presence): the player never polls.
3. **Import**: the dashboard uploads a PDF or a group of images → the server processes them in the background (worker thread) and creates media and slides with the import's tag → progress reaches the dashboard via WebSocket. See [13](13-imports.md).
4. **Scheduled channel switch**: the player evaluates the schedule **locally** every minute (the rules are in the manifest), so the switch happens at the right time even offline. See [11](11-scheduling.md).

## Serving the client

In production the Fastify server also serves the client's static build:

- `/` and `/admin/*` → `index.html` (dashboard SPA)
- `/play/:screenKey` → `play.html` (player bundle, lightweight and without admin code)
- `/api/*` → API
- `/media/*` → media files

In development Vite runs on its own port with a proxy to `/api` and `/media`.

## Configuration (environment variables)

| Variable                 | Default                                                 | Description                                                                                                                 |
| ------------------------ | ------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------- |
| `PORT`                   | `3000`                                                  | HTTP port                                                                                                                   |
| `HOST`                   | `0.0.0.0`                                               | Listening interface                                                                                                         |
| `DATA_DIR`               | `./data`                                                | Folder for database and media                                                                                               |
| `SESSION_SECRET`         | — (mandatory in production)                             | Cookie signing                                                                                                              |
| `PUBLIC_URL`             | —                                                       | Public URL, used to build the screens' links                                                                                |
| `MAX_UPLOAD_MB`          | `500`                                                   | Maximum size of an upload                                                                                                   |
| `IMPORT_MAX_PDF_PAGES`   | `300`                                                   | Maximum pages of an imported PDF                                                                                            |
| `IMPORT_MAX_FILES`       | `500`                                                   | Maximum files in an image import                                                                                            |
| `TRUST_PROXY`            | `false`                                                 | Enable behind a reverse proxy                                                                                               |
| `OUTBOUND_ALLOW_PRIVATE` | `false`                                                 | Lets widgets read from local network addresses (e.g. an internal WordPress). Disables the anti-SSRF protection              |
| `BACKUP_DAILY_AT`        | —                                                       | Automatic daily backup at HH:MM (server time); empty = disabled                                                             |
| `BACKUP_KEEP`            | `7`                                                     | Backup archives to keep (0 = all)                                                                                           |
| `BACKUP_DIR`             | `DATA_DIR/backups`                                      | Folder for backup archives                                                                                                  |
| `COOKIE_SECURE`          | `true` if `PUBLIC_URL` is `https://`, otherwise `false` | Session cookie with the `Secure` attribute. On a LAN over HTTP it must stay `false`, otherwise the browser drops the cookie |
| `LOG_LEVEL`              | `info`                                                  |                                                                                                                             |

## Deploy

- Without Docker: `npm run build` → builds client and server; `npm start` → starts.
- **Docker** (recommended): multi-stage `Dockerfile` (build → production dependencies of the server only → `node:24-bookworm-slim` runtime), a single process that also serves the client. Non-root user, `DATA_DIR=/data` on a volume, healthcheck on `/api/health`, ffmpeg included (can be disabled with the `WITH_FFMPEG=false` build argument).
- `docker-compose.yml`: `app` service with all environment variables exposed (values from `.env`, template in `.env.example`); optional `https` profile with Caddy as reverse proxy and automatic certificates (`docker/Caddyfile`).
- **Published image**: the CI publishes `ghcr.io/azzlabs/lookatme-ds` (linux/amd64 and linux/arm64) for pushes to `master` (`latest`, `sha-<commit>`) and for `vX.Y.Z` tags (`X.Y.Z`, `X.Y`), after checks and the Docker smoke test have passed. `IMAGE`/`IMAGE_TAG` in `.env` choose between the local build and the published image.
- An empty variable counts as unset (so the compose file can pass them all).
- **Backup**: a `.tar.gz` archive with a consistent copy of the database (SQLite backup API, also while the server is running), media and thumbnails. Commands `npm run backup` (`--dest DIR`, `--keep N`) and `npm run restore <archive> --yes` (with the server stopped; the previous database is kept); in the container `node dist/db/cli.js backup|restore`. With `BACKUP_DAILY_AT` the server makes a backup every day and keeps the last `BACKUP_KEEP`.
- Guides: [installation](../docs/installation.md) and [screens in kiosk mode](../docs/kiosk.md).

## Internationalization

- Languages: **English** (default and fallback for any missing text) and **Italian**. Dates and numbers use the `en-GB` and `it-IT` locales.
- Dictionaries: one JSON file per language in `shared/src/i18n/locales/` (`en.json`, `it.json`), shared by server and client. Keys are grouped by area (`errors.*`, `validation.*`, `nav.*`, `widgets.*`, …); `_one`/`_other` suffixes give plural forms and `{name}` is replaced by parameters. A test checks that every language has exactly the English keys.
- `shared/src/i18n/` exposes a small typed translator (no external library): `translate(lang, key, params)`; keys are checked by the TypeScript compiler.
- **Which language**:
  - dashboard: the user's language (`users.language`), chosen in the profile (and in the initial setup);
  - player and operator page (no user): the global setting `screen_language` (Settings page), carried by the manifest and by the operator page's state;
  - API: errors and messages in the user's language; without a session, from `Accept-Language`; otherwise English.
- **Server**: errors are thrown with a key (`new AppError('NOT_FOUND', 'errors.slides.notFound')`) and translated in the error handler; zod messages are derived from the issue code or are keys set in the schemas. Messages sent to the dashboard over WebSocket (notifications) and import errors stored in the database are keys with parameters, translated by the client.
- **Client**: `t(key, params)` from `client/src/lib/i18n.ts`. Each app remembers its language in `localStorage`; changing language reloads the page.
- **Logs** (server and client) are always in English and are not translated.
- Adding a language: a new `locales/<code>.json` with all the keys, plus the code in `LANGUAGES`, `LANGUAGE_NAMES` and `LOCALES` (`shared/src/i18n/index.ts`).

## Non-functional requirements

- The player must work on recent Chromium browsers (Chrome, Edge, Android TV browsers, Raspberry Pi OS) and on recent Safari; no support for IE or for old Smart TV browsers in the MVP.
- 60 fps rendering for transitions and scrolling on Raspberry Pi 4–class hardware: only `transform` and `opacity` animations are used.
- A single instance must handle at least 100 connected screens.
- Structured logs (pino, built into Fastify).
