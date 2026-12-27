# LookAtMe-DS

Digital signage application: a management dashboard (screens, channels, slides) and a full-screen player for the devices. Available in English and Italian (per user; the screens use a global setting).

The specifications are in [`specs/`](specs/README.md). Guides: [installation](docs/installation.md) and [screens in kiosk mode](docs/kiosk.md).

## Structure

| Folder    | Contents                                                 |
| --------- | -------------------------------------------------------- |
| `server/` | Node.js API (Fastify + SQLite/Drizzle)                   |
| `client/` | Dashboard and player (React + Tailwind, Vite)            |
| `shared/` | zod schemas, types and logic shared by server and client |

## Requirements

Node.js 24 or later.

## Running with Docker (production)

All you need is Docker with the Compose plugin. A single container serves the API, WebSocket, media, dashboard and player.

```sh
cp .env.example .env
# in .env set at least SESSION_SECRET (openssl rand -hex 32) and PUBLIC_URL
docker compose up -d --build
```

- Dashboard: `http://<address>:3000/` — the administrator is created on first access.
- Data (database, media, imports) lives in the `lookatme-data` volume.
- All variables are in the `environment` block of [`docker-compose.yml`](docker-compose.yml), with values taken from `.env` (see [`.env.example`](.env.example)).

**Automatic HTTPS** with Caddy and Let's Encrypt: a domain pointing to the machine, ports 80 and 443 free. In `.env`:
`DOMAIN=signage.example.com`, `PUBLIC_URL=https://signage.example.com`, `TRUST_PROXY=true` (and, if you like, `BIND_ADDRESS=127.0.0.1` so port 3000 is not exposed). Then:

```sh
docker compose --profile https up -d --build
```

**Updating**: `git pull && docker compose up -d --build` (database migrations run automatically on startup).

**Published image**: every push to `master` and every `vX.Y.Z` tag publishes `ghcr.io/azzlabs/lookatme-ds` (amd64 and arm64; tags `latest`, `sha-<commit>`, `X.Y.Z`, `X.Y`). Set `IMAGE=ghcr.io/azzlabs/lookatme-ds` in `.env`, then `docker compose pull && docker compose up -d`. See [docs/installation.md](docs/installation.md#using-the-published-image).

**Backup**: automatic every day (`BACKUP_DAILY_AT`, archives in `/data/backups`), or by hand with `docker compose exec app node dist/db/cli.js backup`. Restore and details in [docs/installation.md](docs/installation.md#backup-and-restore).

**Lighter image**: `WITH_FFMPEG=false` in `.env` drops ffmpeg (about half of the image), but videos will no longer get an automatic duration and thumbnail.

## Development

```sh
npm install
npm run dev          # server on :3000 and client on :5173 (with a proxy to /api)
```

- Dashboard: <http://localhost:5173/>
- Player: <http://localhost:5173/play/KEY>

Server configuration: copy `server/.env.example` to `server/.env`.

CI (GitHub Actions, `.github/workflows/ci.yml`) runs on every push and pull request to `dev` and `master`: format check, lint, typecheck, tests and build, plus a build of the Docker image with a smoke test on `/api/health`; on `master` and on `v*` tags it then publishes the image to GHCR.

## Commands

| Command                  | Description                                                      |
| ------------------------ | ---------------------------------------------------------------- |
| `npm run dev`            | server and client in development mode                            |
| `npm run build`          | production build of client and server                            |
| `npm start`              | starts the production server (also serves the client)            |
| `npm test`               | tests of all workspaces                                          |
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

Data (database and media) lives in `server/data/` (configurable with `DATA_DIR`).
