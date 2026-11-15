# LookAtMe-DS

Applicazione di digital signage: dashboard di gestione (schermi, canali, slide) e player a schermo intero per i dispositivi.

Le specifiche sono in [`specs/`](specs/README.md).

## Struttura

| Cartella  | Contenuto                                               |
| --------- | ------------------------------------------------------- |
| `server/` | API Node.js (Fastify + SQLite/Drizzle)                  |
| `client/` | Dashboard e player (React + Tailwind, Vite)             |
| `shared/` | Schemi zod, tipi e logica condivisi tra server e client |

## Requisiti

Node.js 24 o superiore.

## Sviluppo

```sh
npm install
npm run dev          # server su :3000 e client su :5173 (con proxy verso /api)
```

- Dashboard: <http://localhost:5173/>
- Player: <http://localhost:5173/play/CHIAVE>

Configurazione del server: copiare `server/.env.example` in `server/.env`.

## Comandi

| Comando               | Descrizione                                           |
| --------------------- | ----------------------------------------------------- |
| `npm run dev`         | server e client in modalità sviluppo                  |
| `npm run build`       | build di produzione di client e server                |
| `npm start`           | avvia il server di produzione (serve anche il client) |
| `npm test`            | test di tutti i workspace                             |
| `npm run typecheck`   | controllo dei tipi                                    |
| `npm run lint`        | ESLint                                                |
| `npm run format`      | Prettier                                              |
| `npm run db:generate` | genera una migrazione dallo schema Drizzle            |
| `npm run db:migrate`  | applica le migrazioni                                 |
| `npm run db:seed`     | inserisce le impostazioni iniziali                    |

I dati (database e media) stanno in `server/data/` (configurabile con `DATA_DIR`).
