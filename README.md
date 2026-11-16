# LookAtMe-DS

Applicazione di digital signage: dashboard di gestione (schermi, canali, slide) e player a schermo intero per i dispositivi.

Le specifiche sono in [`specs/`](specs/README.md). Guide: [installazione](docs/installazione.md) e [schermi in modalità kiosk](docs/kiosk.md).

## Struttura

| Cartella  | Contenuto                                               |
| --------- | ------------------------------------------------------- |
| `server/` | API Node.js (Fastify + SQLite/Drizzle)                  |
| `client/` | Dashboard e player (React + Tailwind, Vite)             |
| `shared/` | Schemi zod, tipi e logica condivisi tra server e client |

## Requisiti

Node.js 24 o superiore.

## Avvio con Docker (produzione)

Serve solo Docker con il plugin Compose. Un unico container serve API, WebSocket, media, dashboard e player.

```sh
cp .env.example .env
# in .env imposta almeno SESSION_SECRET (openssl rand -hex 32) e PUBLIC_URL
docker compose up -d --build
```

- Dashboard: `http://<indirizzo>:3000/` — al primo accesso si crea l'amministratore.
- Dati (database, media, importazioni) nel volume `lookatme-data`.
- Tutte le variabili sono nel blocco `environment` di [`docker-compose.yml`](docker-compose.yml), con i valori presi da `.env` (vedi [`.env.example`](.env.example)).

**HTTPS automatico** con Caddy e Let's Encrypt: dominio che punta alla macchina, porte 80 e 443 libere. In `.env`:
`DOMAIN=signage.example.com`, `PUBLIC_URL=https://signage.example.com`, `TRUST_PROXY=true` (e, se vuoi, `BIND_ADDRESS=127.0.0.1` per non esporre la porta 3000). Poi:

```sh
docker compose --profile https up -d --build
```

**Aggiornamento**: `git pull && docker compose up -d --build` (le migrazioni del database partono da sole all'avvio).

**Backup**: automatico ogni giorno (`BACKUP_DAILY_AT`, archivi in `/data/backups`), oppure a mano con `docker compose exec app node dist/db/cli.js backup`. Ripristino e dettagli in [docs/installazione.md](docs/installazione.md#backup-e-ripristino).

**Immagine più leggera**: `WITH_FFMPEG=false` in `.env` toglie ffmpeg (circa metà dell'immagine), ma i video non avranno più durata e miniatura automatiche.

## Sviluppo

```sh
npm install
npm run dev          # server su :3000 e client su :5173 (con proxy verso /api)
```

- Dashboard: <http://localhost:5173/>
- Player: <http://localhost:5173/play/CHIAVE>

Configurazione del server: copiare `server/.env.example` in `server/.env`.

## Comandi

| Comando               | Descrizione                                                |
| --------------------- | ---------------------------------------------------------- |
| `npm run dev`         | server e client in modalità sviluppo                       |
| `npm run build`       | build di produzione di client e server                     |
| `npm start`           | avvia il server di produzione (serve anche il client)      |
| `npm test`            | test di tutti i workspace                                  |
| `npm run typecheck`   | controllo dei tipi                                         |
| `npm run lint`        | ESLint                                                     |
| `npm run format`      | Prettier                                                   |
| `npm run db:generate` | genera una migrazione dallo schema Drizzle                 |
| `npm run db:migrate`  | applica le migrazioni                                      |
| `npm run db:seed`     | inserisce le impostazioni iniziali                         |
| `npm run backup`      | archivio di database e media (`-- --dest DIR --keep N`)    |
| `npm run restore`     | ripristina un archivio (`-- <file> --yes`, a server fermo) |

I dati (database e media) stanno in `server/data/` (configurabile con `DATA_DIR`).
