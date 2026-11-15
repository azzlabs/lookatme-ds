# 12 — Roadmap

Milestone in ordine di sviluppo. Ognuna termina con qualcosa di utilizzabile e testato.

## M0 — Fondamenta

- Monorepo npm workspaces (`server`, `client`, `shared`), TypeScript, ESLint + Prettier, Vitest.
- Server Fastify con config da env, log, gestione errori uniforme, health check `GET /api/health`.
- SQLite + Drizzle, prima migrazione, script `db:migrate` e `db:seed`.
- Client Vite con le due entry (`index.html`, `play.html`), Tailwind v4 con i token SB Admin 2.
- Script `dev` che avvia server e client insieme.

## M1 — Utenti e shell della dashboard

- Configurazione iniziale, login/logout, sessioni, rate limit, cambio password.
- Layout SB Admin 2: sidebar (con riduzione), topbar con menu utente, footer, pagina dashboard vuota.
- Componenti base: Card, StatCard, Button, Input, Table, Modal, Toast, ConfirmDialog.
- Infrastruttura liste: helper server per paginazione/ricerca/filtri/ordinamento con whitelist, `DataList` con stato nell'URL, selezione e `BulkActionBar`. Da qui in poi ogni nuova lista la usa.
- Gestione utenti (admin), profilo, registro attività.

## M2 — Media e slide semplici

- Upload multiplo, thumbnail con sharp, metadati video con ffprobe se presente.
- Libreria media.
- Slide `image`, `video`, `frame` con form e anteprima.
- `SlideRenderer` per questi tipi.
- Tag (assegnazione, filtri any/all, pagina di gestione con unisci).
- Azioni bulk sulle slide (tag, durata, visualizzazione, duplica, elimina; l'aggiunta a canale arriva in M3).
- Importazioni: immagini in blocco e PDF → slide, con tag automatico, worker thread e avanzamento via WebSocket.

## M3 — Canali, schermi e player (MVP utilizzabile)

- Canali con elementi ordinabili, durata per elemento con "Applica a tutte", attivazione, validità, azioni bulk sugli elementi.
- Azioni bulk "aggiungi a / rimuovi da canale" e opzione "aggiungi a canale" nelle importazioni.
- Layout **slideshow** con tutte le transizioni.
- Schermi: CRUD, URL pubblico con QR code, rigenerazione chiave.
- Player: manifest, precaricamento, scala/rotazione, fullscreen, wake lock, gestione errori.
- WebSocket player/admin: hello/welcome con versione del manifest e sincronizzazione dell'orologio, ping-pong per la presenza, aggiornamenti, comandi (reload, identify, next, prev), `data:changed` per la dashboard. Nessun polling.
- Dashboard con statistiche e stato schermi.

## M4 — Programmazione

- Regole, algoritmo condiviso con test (inclusi mezzanotte e ora legale), valutazione locale nel player.
- Calendario settimanale e timeline.

## M5 — Widget

- Registro widget e form generato dagli schemi.
- Orologio, data, testo/ticker, QR code, conto alla rovescia.
- Gestore delle sorgenti dati sul server (cache, aggiornamento solo se usate, invio via `widget:data`) + endpoint REST per le anteprime.
- Meteo (Open-Meteo) e feed RSS.
- **WordPress**: modalità lista, articolo e immagine; espansione in più slide nello slideshow.

## M6 — Editor di composizione

- Tela scalata, livelli, selezione, sposta/ridimensiona/ruota, snap e guide.
- Pannello proprietà, palette, elenco livelli, annulla/ripeti, scorciatoie.
- Livelli testo, forma e slide inclusa (con controllo dei cicli).
- Strumento griglia e preset.

## M7 — Layout scroll e grid, rifiniture

- Layout **scroll** e **grid** (paginazione e celle a rotazione).
- Thumbnail generate per widget/frame/composizioni.
- Service Worker per il funzionamento offline del player.
- Dockerfile, comando di backup, documentazione di installazione e kiosk.

## Fase 2 (dopo la v1)

Gruppi di schermi, override immediato, permessi per schermo, recupero password via email, 2FA, tema scuro, overlay di canale, griglie irregolari, transizioni per elemento, altri widget.

## Strategia di test

- **shared**: unit test su schemi zod, sull'algoritmo di programmazione e sulle chiavi delle sorgenti dati.
- **server**: test di integrazione delle API con database SQLite in memoria (`fastify.inject`), inclusi parametri delle liste, azioni bulk (selezione per filtro, elementi saltati) e importazioni con PDF e immagini di esempio; test del protocollo WebSocket.
- **client**: test dei componenti critici (renderer, editor reducer) con Vitest + Testing Library; test end-to-end con Playwright per login, creazione canale e riproduzione sul player (da M3).
