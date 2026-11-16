# 01 — Architettura

## Obiettivi

- Installazione semplice: un solo processo Node, un file SQLite, una cartella per i media. Nessun servizio esterno obbligatorio.
- Lo schermo deve continuare a mostrare contenuti anche se perde la connessione con il server.
- Le modifiche fatte in dashboard devono arrivare agli schermi in pochi secondi, senza ricaricare la pagina a mano.
- Un solo renderer: dashboard (anteprime, editor) e player usano gli stessi componenti per disegnare slide e canali, così l'anteprima è identica a quello che va in onda.

## Stack

| Area              | Scelta                                     | Note                                                                                     |
| ----------------- | ------------------------------------------ | ---------------------------------------------------------------------------------------- |
| Runtime           | Node.js LTS (24.x)                         |                                                                                          |
| Linguaggio        | TypeScript                                 | server, client e `shared/`                                                               |
| HTTP              | Fastify                                    | Plugin ufficiali per cookie, multipart, static, websocket, rate limit                    |
| Database          | SQLite via `better-sqlite3`                | Modalità WAL, foreign keys attive                                                        |
| Query/migrazioni  | Drizzle ORM + drizzle-kit                  | Schema tipizzato e migrazioni SQL versionate                                             |
| Validazione       | zod                                        | Schemi condivisi con il client                                                           |
| Hash password     | argon2id (`@node-rs/argon2`)               |                                                                                          |
| Immagini          | `sharp`                                    | Thumbnail e metadati                                                                     |
| Video             | `ffprobe`/`ffmpeg` se presente nel sistema | Durata, dimensioni e thumbnail; senza ffmpeg si usano valori di default                  |
| PDF               | `pdfjs-dist` + `@napi-rs/canvas`           | Conversione delle pagine in immagini, in un worker thread; nessuna dipendenza di sistema |
| WebSocket         | `@fastify/websocket`                       | Canale realtime per player e dashboard                                                   |
| Client build      | Vite                                       | Due entry: `index.html` (dashboard) e `play.html` (player)                               |
| UI                | React 19 + Tailwind CSS v4                 | Tema SB Admin 2 come token `@theme` (vedi [05](05-dashboard-ui.md))                      |
| Icone             | Lucide (`lucide-react`)                    |                                                                                          |
| Routing           | React Router                               |                                                                                          |
| Dati remoti       | TanStack Query                             | Cache, invalidazione, stati di caricamento                                               |
| Form              | React Hook Form + zod resolver             |                                                                                          |
| Drag & drop       | dnd-kit                                    | Ordinamento slide nei canali, livelli nell'editor                                        |
| Grafici dashboard | Recharts                                   | Solo per statistiche semplici                                                            |

## Struttura del repository

Monorepo con npm workspaces:

```
lookatme-ds/
├── specs/                  # queste specifiche
├── server/
│   ├── src/
│   │   ├── index.ts        # bootstrap Fastify
│   │   ├── config.ts       # lettura env
│   │   ├── db/             # schema drizzle, migrazioni, seed
│   │   ├── modules/        # un modulo per dominio: auth, users, media, slides, channels, screens, schedules, widgets, player
│   │   │   └── <dominio>/  # routes.ts, service.ts, repository.ts
│   │   ├── realtime/       # hub WebSocket
│   │   └── lib/            # utilità (errori, permessi, file system)
│   └── data/               # (gitignored) database.sqlite, media/, thumbs/, imports/ (file temporanei)
├── client/
│   ├── index.html          # entry dashboard
│   ├── play.html           # entry player
│   └── src/
│       ├── admin/          # pagine e componenti della dashboard
│       ├── player/         # app del player
│       ├── render/         # renderer condiviso: SlideRenderer, ChannelRenderer, widget
│       ├── ui/             # componenti del design system (Card, Button, Table, ...)
│       └── lib/            # client API, hook, utilità
└── shared/                 # schemi zod e tipi (config slide, layout canali, manifest, DTO API)
```

> Il workspace `shared/` è una libreria, non un'applicazione: il progetto resta diviso in due moduli (server e client), che importano entrambi da `shared/`.

## Componenti e flussi

```
┌──────────────┐   REST + cookie sessione    ┌──────────────────────┐
│  Dashboard   │ ──────────────────────────▶ │                      │
│  (browser)   │ ◀── WS /api/ws/admin ────── │      Server Node     │
└──────────────┘   (stato schermi live)      │  Fastify + SQLite    │
                                             │                      │
┌──────────────┐   GET manifest (chiave)     │  data/database.sqlite│
│   Player     │ ──────────────────────────▶ │  data/media/*        │
│ (schermo)    │ ◀── WS /api/ws/player ───── │                      │
└──────────────┘   (aggiornamenti, comandi)  └──────────────────────┘
```

1. **Modifica contenuti**: un editor salva una slide → il server ricalcola quali schermi ne sono interessati (slide → canali → schermi, anche tramite composizioni e programmazioni) → invia `manifest:updated` sul WebSocket di quegli schermi → il player riscarica il manifest e lo applica alla fine della slide corrente.
2. **Avvio player**: il dispositivo apre `/play/<screenKey>` → scarica il manifest → precarica i media → inizia la riproduzione → apre il WebSocket. Da quel momento ogni comunicazione in tempo reale passa dal WebSocket (aggiornamenti, comandi, dati dei widget, presenza): il player non fa mai polling.
3. **Importazione**: la dashboard carica un PDF o un gruppo di immagini → il server le elabora in background (worker thread), crea media e slide con il tag dell'importazione → l'avanzamento arriva alla dashboard via WebSocket. Vedi [13](13-importazioni.md).
4. **Cambio canale programmato**: il player valuta la programmazione **in locale** ogni minuto (le regole sono nel manifest), così il cambio avviene all'orario giusto anche offline. Vedi [11](11-programmazione.md).

## Servire il client

In produzione il server Fastify serve anche il build statico del client:

- `/` e `/admin/*` → `index.html` (SPA dashboard)
- `/play/:screenKey` → `play.html` (bundle player, leggero e senza codice admin)
- `/api/*` → API
- `/media/*` → file dei media

In sviluppo Vite gira sulla sua porta con proxy verso `/api` e `/media`.

## Configurazione (variabili d'ambiente)

| Variabile                | Default                                                 | Descrizione                                                                                                                |
| ------------------------ | ------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------- |
| `PORT`                   | `3000`                                                  | Porta HTTP                                                                                                                 |
| `HOST`                   | `0.0.0.0`                                               | Interfaccia di ascolto                                                                                                     |
| `DATA_DIR`               | `./data`                                                | Cartella di database e media                                                                                               |
| `SESSION_SECRET`         | — (obbligatoria in produzione)                          | Firma dei cookie                                                                                                           |
| `PUBLIC_URL`             | —                                                       | URL pubblico, usato per generare i link degli schermi                                                                      |
| `MAX_UPLOAD_MB`          | `500`                                                   | Dimensione massima di un upload                                                                                            |
| `IMPORT_MAX_PDF_PAGES`   | `300`                                                   | Pagine massime di un PDF importato                                                                                         |
| `IMPORT_MAX_FILES`       | `500`                                                   | File massimi in un'importazione di immagini                                                                                |
| `TRUST_PROXY`            | `false`                                                 | Da attivare dietro un reverse proxy                                                                                        |
| `OUTBOUND_ALLOW_PRIVATE` | `false`                                                 | Permette ai widget di leggere da indirizzi della rete locale (es. un WordPress interno). Disattiva la protezione anti-SSRF |
| `BACKUP_DAILY_AT`        | —                                                       | Backup automatico giornaliero alle HH:MM (ora del server); vuoto = disattivato                                             |
| `BACKUP_KEEP`            | `7`                                                     | Archivi di backup da conservare (0 = tutti)                                                                                |
| `BACKUP_DIR`             | `DATA_DIR/backups`                                      | Cartella degli archivi di backup                                                                                           |
| `COOKIE_SECURE`          | `true` se `PUBLIC_URL` è `https://`, altrimenti `false` | Cookie di sessione con attributo `Secure`. In LAN via HTTP deve restare `false`, altrimenti il browser scarta il cookie    |
| `LOG_LEVEL`              | `info`                                                  |                                                                                                                            |

## Deploy

- Senza Docker: `npm run build` → build di client e server; `npm start` → avvio.
- **Docker** (consigliato): `Dockerfile` multi-stage (build → dipendenze di produzione del solo server → runtime `node:24-bookworm-slim`), processo unico che serve anche il client. Utente non root, `DATA_DIR=/data` su volume, healthcheck su `/api/health`, ffmpeg incluso (disattivabile con l'argomento di build `WITH_FFMPEG=false`).
- `docker-compose.yml`: servizio `app` con tutte le variabili d'ambiente esposte (valori da `.env`, modello in `.env.example`); profilo facoltativo `https` con Caddy come reverse proxy e certificati automatici (`docker/Caddyfile`).
- Una variabile vuota vale come non impostata (così il compose può passarle tutte).
- **Backup**: archivio `.tar.gz` con una copia consistente del database (API di backup di SQLite, anche a server acceso), media e miniature. Comandi `npm run backup` (`--dest DIR`, `--keep N`) e `npm run restore <archivio> --yes` (a server fermo; il database precedente viene conservato); nel container `node dist/db/cli.js backup|restore`. Con `BACKUP_DAILY_AT` il server fa un backup ogni giorno e tiene gli ultimi `BACKUP_KEEP`.
- Guide: [installazione](../docs/installazione.md) e [schermi in modalità kiosk](../docs/kiosk.md).

## Requisiti non funzionali

- Il player deve funzionare su browser Chromium recenti (Chrome, Edge, browser di Android TV, Raspberry Pi OS) e su Safari recente; nessun supporto per IE o per browser vecchi delle Smart TV in MVP.
- Rendering a 60 fps per transizioni e scroll su hardware tipo Raspberry Pi 4: si usano solo animazioni su `transform` e `opacity`.
- Una singola istanza deve reggere almeno 100 schermi collegati.
- Log strutturati (pino, integrato in Fastify).
