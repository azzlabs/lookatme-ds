<div align="center">

<img src="docs/assets/logo.svg" alt="LookAtMe-DS logo" width="112" height="112">

# LookAtMe-DS

**Self-hosted, open-source digital signage for TVs, monitors and totems.**
Manage screens, channels and slides from a web dashboard; play them full screen on any device with a browser.

[![CI](https://github.com/azzlabs/lookatme-ds/actions/workflows/ci.yml/badge.svg?branch=master)](https://github.com/azzlabs/lookatme-ds/actions/workflows/ci.yml)
[![License: GPL v3](https://img.shields.io/badge/license-GPLv3-blue.svg)](LICENSE)
[![Docker image](https://img.shields.io/badge/ghcr.io-azzlabs%2Flookatme--ds-2496ED?logo=docker&logoColor=white)](https://github.com/azzlabs/lookatme-ds/pkgs/container/lookatme-ds)
![Node.js](https://img.shields.io/badge/node-%E2%89%A524-339933?logo=nodedotjs&logoColor=white)
![TypeScript](https://img.shields.io/badge/TypeScript-3178C6?logo=typescript&logoColor=white)
![React](https://img.shields.io/badge/React-149ECA?logo=react&logoColor=white)
![SQLite](https://img.shields.io/badge/SQLite-003B57?logo=sqlite&logoColor=white)

[Features](#features) · [Screenshots](#screenshots) · [Quick start](#quick-start) · [Building from source](#building-from-source) · [Docs](#documentation) · [License](#license)

<img src="docs/screenshots/player-lobby.png" alt="A LookAtMe-DS screen showing a composition with clock, weather, QR code and a news ticker" width="860">

</div>

> [!WARNING]
> **This project is vibe-coded.** LookAtMe-DS was written largely by [Claude](https://claude.com/claude-code), Anthropic's AI model, under human direction. It ships with tests and CI, but it is released **as-is, with no warranty of any kind** and no promise of support. Read the code before you rely on it in production.
>
> You are free to **use, study, modify and redistribute** it under the terms of the [GNU GPL v3](LICENSE).

## Features

**One container, every screen.** A single Docker image serves the REST API, the WebSocket channel, the media, the admin dashboard and the player. No cloud account, no subscription, no per-screen fees. Your content stays on your server.

### Screens and player

- **Zero-install player.** Any device with a modern browser becomes a screen: smart TVs, Raspberry Pi, mini PCs, Android sticks, tablets. Open `/play/<key>` and you're done.
- **Secret-key URLs with QR codes** to set up a device in seconds. Regenerate the key at any time to revoke access.
- **Real-time control** over WebSocket, with no polling: online/offline status, instant content updates, and remote **reload / identify / next / previous** commands.
- **Works offline.** The player caches the manifest, widget data and media, and keeps playing when the network drops.
- **Landscape and portrait**, any resolution from HD to 4K, with automatic scaling and rotation.
- **Kiosk-ready**: hidden cursor, wake lock, automatic reconnection and a nightly reload. See the [kiosk guide](docs/kiosk.md).

### Content

- **Slide types**: image, video, web page (iframe), widget and **composition**.
- **Visual composition editor**: layers on a canvas with drag, resize, rotate, snapping and guides, undo/redo, keyboard shortcuts, a grid tool and presets. Mix backgrounds, text, shapes, widgets, web pages and even other slides.
- **Built-in widgets**: clock (digital and analog), date, text and news **ticker**, countdown, QR code, **weather** (Open-Meteo, no API key), **RSS feeds**, **WordPress** posts, and a **"now serving"** queue display.
- **Media library** with automatic thumbnails, and video duration via ffmpeg.
- **Bulk imports**: turn a **PDF into slides** (one per page) or upload hundreds of images at once, tagged automatically.
- **Tags and bulk actions** to filter, organize and edit many slides in one go.

### Channels and scheduling

- **Three channel layouts**: **slideshow** (10 transitions, Ken Burns effect, shuffle), continuous **scroll**, and a multi-cell **grid** for menu boards.
- **Per-item duration, enabling and validity windows**: run a promo only until the end of the month.
- **Scheduling with priorities**: switch channels by day of the week, time of day and date range, with a weekly calendar that shows exactly what goes on air. Midnight and DST are handled correctly.

### Queue management

- **Ticket calling ("call number")**: an operator page for each desk, a big-number display on the screens with call history and an optional chime.

### Administration

- **Users and roles** (admin, editor, viewer), secure sessions, login rate limiting, CSRF protection.
- **Activity log** of every change.
- **Automatic daily backups**, plus backup/restore and password-reset CLIs.
- **Automatic HTTPS** with the bundled Caddy profile and Let's Encrypt.
- **Multilingual**: English and Italian, chosen per user, with a separate global setting for screens.

## Screenshots

<table>
  <tr>
    <td width="50%"><img src="docs/screenshots/dashboard.png" alt="Dashboard with statistics and screen status"><br><sub><b>Dashboard</b>: screens online, content stats, upcoming schedule changes.</sub></td>
    <td width="50%"><img src="docs/screenshots/composition-editor.png" alt="Composition editor with layers, canvas and properties panel"><br><sub><b>Composition editor</b>: layered slides with widgets, text and shapes.</sub></td>
  </tr>
  <tr>
    <td><img src="docs/screenshots/channel-editor.png" alt="Channel editor with sortable slide list and live preview"><br><sub><b>Channel editor</b>: sortable slides, durations, live preview.</sub></td>
    <td><img src="docs/screenshots/channel-grid.png" alt="Grid layout channel used as a cafeteria menu board"><br><sub><b>Grid layout</b>: a menu board in four cells.</sub></td>
  </tr>
  <tr>
    <td><img src="docs/screenshots/slides.png" alt="Slide library with tags sidebar and filters"><br><sub><b>Slide library</b>: tags, filters, bulk actions.</sub></td>
    <td><img src="docs/screenshots/schedules.png" alt="Weekly scheduling calendar for a screen"><br><sub><b>Scheduling</b>: weekly calendar with what's actually on air.</sub></td>
  </tr>
  <tr>
    <td><img src="docs/screenshots/screens.png" alt="List of screens with status, channel on air and resolution"><br><sub><b>Screens</b>: status, channel on air, remote commands.</sub></td>
    <td><img src="docs/screenshots/player-counter.png" alt="Now serving display with the called number and history"><br><sub><b>Queue display</b>: "now serving" with call history.</sub></td>
  </tr>
</table>

## Quick start

All you need is **Docker** with the Compose plugin.

```sh
git clone https://github.com/azzlabs/lookatme-ds.git
cd lookatme-ds
cp .env.example .env
# Edit .env: set at least SESSION_SECRET (openssl rand -hex 32) and PUBLIC_URL
docker compose up -d --build
```

Open `http://<your-server>:3000/`. **The administrator account is created on first access.** Then:

1. Upload some images or videos under **Media**, or import a PDF.
2. Create **slides**, and add them to a **channel**.
3. Create a **screen**, assign the channel, and open its player URL (or scan its QR code) on the device.

### Use the prebuilt image

Every push to `master` and every `vX.Y.Z` tag publishes a multi-arch image (amd64 and arm64, so a Raspberry Pi works) to GitHub Container Registry:

```sh
# in .env
IMAGE=ghcr.io/azzlabs/lookatme-ds

docker compose pull && docker compose up -d
```

Tags: `latest`, `X.Y.Z`, `X.Y` and `sha-<commit>`.

### Automatic HTTPS

Point a domain at the machine and keep ports 80 and 443 free. Then set these in `.env`:

```sh
DOMAIN=signage.example.com
PUBLIC_URL=https://signage.example.com
TRUST_PROXY=true
BIND_ADDRESS=127.0.0.1   # optional: don't expose port 3000
```

```sh
docker compose --profile https up -d --build
```

### Day-to-day operations

| Task              | How                                                                                                |
| ----------------- | -------------------------------------------------------------------------------------------------- |
| **Update**        | `git pull && docker compose up -d --build` (migrations run on startup)                             |
| **Backup**        | automatic every day (`BACKUP_DAILY_AT`), or `docker compose exec app node dist/db/cli.js backup`   |
| **Restore**       | see [Backup and restore](docs/installation.md#backup-and-restore)                                  |
| **Smaller image** | `WITH_FFMPEG=false` in `.env` (about half the size; videos lose automatic duration and thumbnails) |

All settings live in [`.env.example`](.env.example) and [`docker-compose.yml`](docker-compose.yml). Data (database, media, imports, backups) is kept in the `lookatme-data` volume.

## Building from source

**Requirements:** Node.js **24 or later** and npm. ffmpeg is optional (for video thumbnails and durations).

```sh
npm install
npm run dev
```

- Dashboard: <http://localhost:5173/>
- Player: <http://localhost:5173/play/KEY>

The server runs on `:3000`, and the Vite dev server on `:5173` proxies `/api` to it. To configure the server, copy `server/.env.example` to `server/.env`.

**Production build without Docker:**

```sh
npm ci
npm run build      # builds the client (Vite) and the server (tsup)
npm run db:migrate
npm start          # serves API, WebSocket, media, dashboard and player on :3000
```

In production, `SESSION_SECRET` (at least 32 random characters) is required. Data goes to `server/data/` by default (`DATA_DIR` changes it). See [docs/installation.md](docs/installation.md#running-without-docker) for a systemd setup and reverse-proxy notes.

**Docker image from source:**

```sh
docker build -t lookatme-ds .
# without ffmpeg
docker build --build-arg WITH_FFMPEG=false -t lookatme-ds:slim .
```

### Project structure

| Folder    | Contents                                                       |
| --------- | -------------------------------------------------------------- |
| `server/` | Node.js API: Fastify, WebSocket, SQLite with Drizzle ORM       |
| `client/` | Dashboard, player and operator page: React, Tailwind CSS, Vite |
| `shared/` | zod schemas, types, i18n and logic shared by server and client |
| `specs/`  | Functional and technical [specifications](specs/README.md)     |
| `docs/`   | Installation and kiosk guides                                  |

### Commands

| Command                  | Description                                                      |
| ------------------------ | ---------------------------------------------------------------- |
| `npm run dev`            | server and client in development mode                            |
| `npm run build`          | production build of client and server                            |
| `npm start`              | starts the production server (also serves the client)            |
| `npm test`               | tests of all workspaces (Vitest)                                 |
| `npm run typecheck`      | type checking                                                    |
| `npm run lint`           | ESLint                                                           |
| `npm run format`         | Prettier                                                         |
| `npm run db:generate`    | generates a migration from the Drizzle schema                    |
| `npm run db:migrate`     | applies the migrations                                           |
| `npm run db:seed`        | inserts the initial settings                                     |
| `npm run backup`         | archive of database and media (`-- --dest DIR --keep N`)         |
| `npm run restore`        | restores an archive (`-- <file> --yes`, with the server stopped) |
| `npm run users`          | lists the users                                                  |
| `npm run reset-password` | new password for a user (`-- <email\|id> [--password PWD]`)      |

CI (GitHub Actions) runs on every push and pull request to `dev` and `master`. It checks formatting, then runs lint, typecheck, tests and the build, builds the Docker image and smoke-tests `/api/health`. On `master` and on `v*` tags, it then publishes the image to GHCR.

## Documentation

- [Installation](docs/installation.md): Docker, HTTPS, running without Docker, updates, backups
- [Screens in kiosk mode](docs/kiosk.md): Raspberry Pi, Linux, Windows, Android and smart TVs
- [Specifications](specs/README.md): architecture, data model, API, player, widgets, scheduling

## Contributing

Issues and pull requests are welcome, with no guarantee of a timely answer (see the [disclaimer](#disclaimer)). Before you open a PR, run `npm run format && npm run lint && npm run typecheck && npm test`.

## Disclaimer

This software was built mostly through AI-assisted development ("vibe coding") with Claude. It is provided **"as is", without warranty of any kind**, express or implied. The authors are not liable for any damage arising from its use. Review it, test it and run it at your own risk.

## License

LookAtMe-DS is free software, released under the **[GNU General Public License v3.0](LICENSE)** or (at your option) any later version. You can use, study, share and modify it. If you distribute it or a modified version, you must do so under the same license and make the source code available.

<sub>Keywords: digital signage, open-source digital signage, self-hosted digital signage, signage software, digital signage CMS, kiosk display, menu board, Raspberry Pi signage, TV dashboard, info screen, queue management display, Docker.</sub>
