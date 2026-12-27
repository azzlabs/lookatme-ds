# Installation

This guide explains how to get LookAtMe-DS running on a server and keep it up to date.
To prepare the screen devices see [kiosk.md](kiosk.md).

LookAtMe-DS is a single Node.js process that serves everything: API, WebSocket, media, dashboard
and player. The data (SQLite database, media, thumbnails, imports, backups) lives in a single
folder, `DATA_DIR`.

## Requirements

- **With Docker** (recommended): Docker with the Compose plugin. Nothing else.
- **Without Docker**: Node.js 24 or later. Optionally `ffmpeg` (video duration and thumbnails)
  and `tar` (backups, already present on Linux and macOS).
- An always-on machine reachable by the screens: a small server, a VM or a mini PC.
  For a few dozen screens 1 CPU and 1 GB of RAM are enough; disk space depends on the videos.

## Running with Docker

```sh
git clone <repository> lookatme-ds && cd lookatme-ds
cp .env.example .env
openssl rand -hex 32        # copy the result into SESSION_SECRET in .env
docker compose up -d --build
```

Open `http://<server-address>:3000/`: on first access you create the administrator and choose
the time zone.

In `.env` also set `PUBLIC_URL` to the address the screens use to reach the server
(e.g. `http://192.168.1.10:3000`): it is used for the screens' links and QR codes.

All variables are in the `environment` block of `docker-compose.yml`, each with a comment;
values are changed in `.env`. After a change: `docker compose up -d`.

### Using the published image

Instead of building on the server you can use the image published on GitHub Container Registry
(amd64 and arm64, so it also runs on a Raspberry Pi 4/5). You still need `docker-compose.yml`,
`.env.example` and, for HTTPS, `docker/Caddyfile` from the repository. In `.env`:

```sh
IMAGE=ghcr.io/azzlabs/lookatme-ds
IMAGE_TAG=latest            # or a version, e.g. 1.2.0 (tags vX.Y.Z of the repository)
```

Then start without `--build`:

```sh
docker compose pull
docker compose up -d
```

`latest` follows the `master` branch; `sha-<commit>` tags identify a single build.

### HTTPS (recommended)

With a domain pointing to the server and ports 80 and 443 free, the `https` profile also starts
Caddy, which obtains and renews the certificate by itself:

```sh
# in .env
DOMAIN=signage.example.com
PUBLIC_URL=https://signage.example.com
TRUST_PROXY=true
BIND_ADDRESS=127.0.0.1      # port 3000 stays reachable only by Caddy

docker compose --profile https up -d --build
```

Why it's worth it:

- the player works **fully offline** only over HTTPS (or on `localhost`): the browser enables
  the Service Worker, which keeps the page and media even after a restart without network;
- session cookies are marked `Secure`.

On a local network without a domain you can stay on HTTP: everything works, but after a device
restart without network the player starts again only if the browser still has the page cached
(content and widget data stay saved on the device anyway).

If there is already another reverse proxy in front of the server (nginx, Traefik…), set
`TRUST_PROXY=true`, forward WebSockets too (`/api/ws/…`) and raise the request size limit
(`MAX_UPLOAD_MB`, default 500 MB).

## Running without Docker

```sh
npm ci
npm run build
cp server/.env.example server/.env    # set SESSION_SECRET, PUBLIC_URL, DATA_DIR
NODE_ENV=production npm start
```

Example systemd service (`/etc/systemd/system/lookatme.service`):

```ini
[Unit]
Description=LookAtMe-DS
After=network-online.target

[Service]
WorkingDirectory=/opt/lookatme-ds
Environment=NODE_ENV=production
ExecStart=/usr/bin/npm start
Restart=always
User=lookatme

[Install]
WantedBy=multi-user.target
```

## Updating

```sh
git pull
docker compose up -d --build      # or: npm ci && npm run build and restart the service
```

With the published image: `docker compose pull && docker compose up -d`.

Database migrations run automatically on startup. Players reload themselves every night at
4:00; to update them right away use "Reload" on the screens from the dashboard.

## Backup and restore

A backup is a `.tar.gz` archive with a consistent copy of the database (taken even while the
server is running) plus media and thumbnails.

**Automatic**: with `BACKUP_DAILY_AT=03:30` (default in docker-compose) the server creates an
archive every day in `DATA_DIR/backups` and keeps the last `BACKUP_KEEP` (default 7).
The archives are on the same disk as the data: **copy them elsewhere regularly** (NAS, cloud).

**By hand**:

```sh
# Docker
docker compose exec app node dist/db/cli.js backup
docker compose cp app:/data/backups ./backups          # copies the archives out of the container

# Without Docker
npm run backup -- --dest /path/to/backups --keep 30
```

**Restore** (with the server stopped; the current database is kept as
`database.sqlite.before-restore-<date>`):

```sh
# Docker: the archive must be inside the volume, e.g. /data/backups/
docker compose stop app
docker compose run --rm app node dist/db/cli.js restore /data/backups/lookatme-2026-11-16T03-30-00.tar.gz --yes
docker compose start app

# Without Docker
npm run restore -- /path/to/lookatme-2026-11-16T03-30-00.tar.gz --yes
```

## Forgotten password

There is no "forgot password" e-mail flow. Another admin can reset it from **Users**; otherwise
use the CLI on the server. Without `--password` a temporary password is generated and printed.
Either way it must be changed at the next login, and the user's open sessions are closed.

```sh
# Docker
docker compose exec app node dist/db/cli.js users
docker compose exec app node dist/db/cli.js reset-password admin@example.com

# Without Docker
npm run users
npm run reset-password -- admin@example.com            # or the id shown by "users"
npm run reset-password -- 1 --password 'new-password'
```

## Common problems

| Symptom                                           | Likely cause and solution                                                                       |
| ------------------------------------------------- | ----------------------------------------------------------------------------------------------- |
| Login doesn't stick (you end up back at login)    | `COOKIE_SECURE=true` but the site is on HTTP: leave it empty or `false`.                        |
| Screens always show as "offline"                  | The proxy doesn't forward the `/api/ws/player` WebSockets.                                      |
| Videos have no duration or thumbnail              | `ffmpeg` is missing (the Docker image includes it, unless `WITH_FFMPEG=false`).                 |
| Weather, RSS or WordPress "not available"         | The server can't reach the internet; an internal WordPress needs `OUTBOUND_ALLOW_PRIVATE=true`. |
| A web page stays blank in the slide               | The site forbids embedding: use "Check" in the slide editor.                                    |
| The player doesn't restart offline after a reboot | HTTPS is needed for the Service Worker (see above) and the browser must not be in private mode. |
