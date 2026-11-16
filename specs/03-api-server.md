# 03 — API server

## Principio: REST per i dati, WebSocket per il tempo reale

- **REST** (`/api/*`) per tutte le letture e scritture: dashboard, download del manifest da parte del player, upload.
- **WebSocket** solo per ciò che deve arrivare _quando succede_, senza che nessuno chieda: notifiche di aggiornamento, comandi agli schermi, stato degli schermi, dati dei widget, avanzamento delle importazioni.
- **Nessun polling**: né il player né la dashboard interrogano il server a intervalli regolari. Il player fa una richiesta REST solo quando il WebSocket gli dice che c'è qualcosa di nuovo (o quando si riconnette e scopre di essere indietro).

## Convenzioni generali

- Base path: `/api`. Tutte le richieste e risposte sono JSON, tranne upload e file.
- Autenticazione della dashboard con cookie di sessione `lam_sid` (`HttpOnly`, `SameSite=Lax`, `Secure` in produzione). Vedi [04](04-utenti-autenticazione.md).
- Protezione CSRF: le richieste che modificano dati devono avere l'header `X-Requested-With: lookatme` (il client lo aggiunge sempre); con `SameSite=Lax` questo basta per bloccare richieste da altri siti.
- Validazione input con zod; schemi in `shared/`.
- Messaggi di errore in italiano.
- Errori in un formato unico:

```json
{ "error": { "code": "VALIDATION_ERROR", "message": "Testo leggibile", "details": {} } }
```

| HTTP | `code`                | Quando                                           |
| ---- | --------------------- | ------------------------------------------------ |
| 400  | `VALIDATION_ERROR`    | input non valido (`details` = errori per campo)  |
| 401  | `UNAUTHENTICATED`     | sessione assente o scaduta                       |
| 403  | `FORBIDDEN`           | ruolo insufficiente                              |
| 404  | `NOT_FOUND`           |                                                  |
| 409  | `CONFLICT` / `IN_USE` | slug duplicato, entità in uso (`details.usedBy`) |
| 413  | `PAYLOAD_TOO_LARGE`   | upload troppo grande                             |
| 429  | `RATE_LIMITED`        | troppi tentativi di login                        |

Permessi: **V** = viewer, **E** = editor, **A** = admin. Ogni ruolo include i permessi di quelli precedenti.

## Liste: paginazione, ricerca, filtri, ordinamento

**Tutte** le liste esposte dall'API sono paginate, cercabili, filtrabili e ordinabili lato server, con gli stessi parametri:

| Parametro            | Esempio                                       | Note                                                                                 |
| -------------------- | --------------------------------------------- | ------------------------------------------------------------------------------------ |
| `page`               | `1`                                           | da 1                                                                                 |
| `pageSize`           | `25`                                          | valori ammessi 10, 25, 50, 100                                                       |
| `q`                  | `promo natale`                                | ricerca testuale, senza distinzione di maiuscole e accenti, sui campi indicati sotto |
| `sort`               | `updatedAt`                                   | solo i campi ammessi per quella lista; altrimenti `400`                              |
| `order`              | `desc`                                        | `asc` \| `desc`                                                                      |
| filtri               | `type=image,video`                            | parametri con nome; valori multipli separati da virgola (= OR)                       |
| filtri di intervallo | `createdFrom=2026-11-01&createdTo=2026-11-30` | date `YYYY-MM-DD` inclusive nel fuso globale                                         |

Risposta:

```json
{ "items": [], "total": 132, "page": 1, "pageSize": 25 }
```

L'ordinamento ha sempre `id` come criterio secondario, così la paginazione è stabile.

| Lista             | `q` cerca in            | Filtri                                                                                                                                                                | Ordinamenti                                                   |
| ----------------- | ----------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------- |
| Slide             | nome, nomi dei tag      | `type`, `tags` + `tagMode=any\|all`, `untagged=true`, `importId`, `channelId` (slide in quel canale), `unused=true` (in nessun canale), `createdBy`, `createdFrom/To` | `name`, `type`, `createdAt`, `updatedAt`, `defaultDurationMs` |
| Tag               | nome                    | `unused=true`                                                                                                                                                         | `name`, `slideCount`, `createdAt`                             |
| Media             | nome originale          | `kind`, `inUse=true\|false`, `importId`, `createdFrom/To`                                                                                                             | `name`, `sizeBytes`, `durationMs`, `createdAt`                |
| Importazioni      | nome                    | `kind`, `status`, `createdBy`                                                                                                                                         | `createdAt`, `name`, `status`                                 |
| Canali            | nome, slug, descrizione | `layout`, `screenId` (canali usati da uno schermo)                                                                                                                    | `name`, `layout`, `itemCount`, `updatedAt`                    |
| Schermi           | nome, slug, posizione   | `status=online\|offline`, `channelId` (in onda o predefinito)                                                                                                         | `name`, `location`, `lastSeenAt`, `status`                    |
| Programmazioni    | nome, nome del canale   | `screenId`, `channelId`, `state=active\|future\|expired`, `enabled`                                                                                                   | `name`, `priority`, `startDate`, `updatedAt`                  |
| Utenti            | nome, email             | `role`, `active`                                                                                                                                                      | `name`, `email`, `role`, `lastLoginAt`                        |
| Registro attività | dettagli                | `userId`, `action`, `entity`, `from/to`                                                                                                                               | `createdAt`                                                   |

**Eccezione**: gli elementi di un canale non sono paginati, perché vanno riordinati con il trascinamento; vedi [07](07-canali.md#elementi-del-canale).

## Azioni bulk

Le azioni bulk lavorano su una **selezione**, che può essere:

```jsonc
{ "ids": [4, 8, 15] }                                  // elementi spuntati a mano
{ "filter": { "q": "natale", "tags": [3], "type": ["image"] } }  // "tutti i 132 risultati"
{ "filter": { ... }, "excludeIds": [8] }               // tutti i risultati tranne alcuni
```

Il filtro ha gli stessi campi della lista corrispondente. Il server risolve la selezione, applica l'azione in **una transazione** ed esegue un'unica propagazione degli aggiornamenti agli schermi.

Risposta:

```json
{ "affected": 130, "skipped": [{ "id": 21, "reason": "Usata nella composizione \"Home\"" }] }
```

Limite: 5000 elementi per richiesta. Ogni azione bulk produce una sola riga nel registro attività con l'azione e gli id coinvolti.

## Autenticazione e profilo

| Metodo | Path                                  | Ruolo                    | Descrizione                                                 |
| ------ | ------------------------------------- | ------------------------ | ----------------------------------------------------------- |
| GET    | `/api/setup`                          | pubblico                 | `{ needsSetup: boolean }`: true se non esiste nessun utente |
| POST   | `/api/setup`                          | pubblico, una sola volta | crea il primo admin; poi risponde `409`                     |
| POST   | `/api/auth/login`                     | pubblico                 | `{ email, password, remember }` → imposta il cookie         |
| POST   | `/api/auth/logout`                    | V                        |                                                             |
| GET    | `/api/auth/me`                        | V                        | utente corrente                                             |
| PATCH  | `/api/auth/me`                        | V                        | modifica nome ed email                                      |
| POST   | `/api/auth/me/password`               | V                        | `{ currentPassword, newPassword }`                          |
| GET    | `/api/auth/me/sessions`               | V                        | sessioni attive dell'utente                                 |
| DELETE | `/api/auth/me/sessions/:id`           | V                        | chiude una sessione                                         |
| POST   | `/api/auth/me/sessions/revoke-others` | V                        | chiude tutte le sessioni tranne quella corrente             |

## Utenti

| Metodo | Path                            | Ruolo                                                                                     |
| ------ | ------------------------------- | ----------------------------------------------------------------------------------------- |
| GET    | `/api/users`                    | A                                                                                         |
| POST   | `/api/users`                    | A                                                                                         |
| GET    | `/api/users/:id`                | A                                                                                         |
| PATCH  | `/api/users/:id`                | A                                                                                         |
| POST   | `/api/users/:id/reset-password` | A — genera una password temporanea e imposta `must_change_password`                       |
| DELETE | `/api/users/:id`                | A — non si può eliminare sé stessi né l'ultimo admin                                      |
| POST   | `/api/users/bulk`               | A — azioni `activate`, `deactivate` (saltando il proprio account e l'ultimo admin attivo) |

## Media

| Metodo | Path              | Ruolo | Note                                                              |
| ------ | ----------------- | ----- | ----------------------------------------------------------------- |
| GET    | `/api/media`      | V     | lista                                                             |
| POST   | `/api/media`      | E     | `multipart/form-data`, uno o più file; crea solo media, non slide |
| GET    | `/api/media/:id`  | V     | include `usedBy`                                                  |
| PATCH  | `/api/media/:id`  | E     | rinomina                                                          |
| DELETE | `/api/media/:id`  | E     | `409 IN_USE` se usato                                             |
| POST   | `/api/media/bulk` | E     | azioni: `delete` (i media in uso vengono saltati)                 |

Tipi accettati: `image/jpeg`, `image/png`, `image/webp`, `image/gif`, `image/svg+xml`, `video/mp4`, `video/webm`. Il controllo si fa sul contenuto del file, non solo sull'estensione. I PDF si caricano solo tramite le importazioni.

Gli SVG non vengono modificati: `/media` e `/thumbs` sono serviti con `Content-Security-Policy: default-src 'none'; …; sandbox` e `X-Content-Type-Options: nosniff`, così uno script dentro un SVG non viene eseguito nemmeno aprendo il file direttamente (dentro `<img>` i browser non eseguono comunque script).

### File statici

- `GET /media/:uid.:ext` — file originale, con supporto `Range` (necessario per i video) e `Cache-Control: public, max-age=31536000, immutable`.
- `GET /thumbs/:uid.webp` — thumbnail.

Gli URL dei media sono pubblici ma non indovinabili (UUID): il player li carica senza sessione.

## Slide

| Metodo | Path                          | Ruolo | Note                                                                                                                                 |
| ------ | ----------------------------- | ----- | ------------------------------------------------------------------------------------------------------------------------------------ |
| GET    | `/api/slides`                 | V     | lista; ogni elemento include `tags` e `channelCount`                                                                                 |
| POST   | `/api/slides`                 | E     |                                                                                                                                      |
| GET    | `/api/slides/:id`             | V     | include `tags`, `usedBy` (canali, composizioni) e `ancestors` (composizioni che la includono, anche indirettamente: non includibili) |
| PUT    | `/api/slides/:id`             | E     | sostituisce `config` (validata per tipo) e `tagIds`                                                                                  |
| POST   | `/api/slides/:id/duplicate`   | E     |                                                                                                                                      |
| POST   | `/api/slides/:id/thumbnail`   | E     | upload PNG/WebP generato dal client                                                                                                  |
| DELETE | `/api/slides/:id`             | E     | `409 IN_USE` se usata in canali o composizioni; `?force=true` la toglie da entrambi (i livelli che la includono vengono eliminati)   |
| GET    | `/api/slides/:id/render-data` | V     | `{ slide, media, slides }`: la slide, i media e le slide incluse (anche annidate), nello stesso formato del manifest                 |
| POST   | `/api/slides/bulk`            | E     | vedi sotto                                                                                                                           |

### Azioni bulk sulle slide (`POST /api/slides/bulk`)

```jsonc
{
  "selection": { "filter": { "tags": [12] } },
  "action": { "type": "addToChannel", "channelId": 3, "position": "end", "durationMs": 8000 },
}
```

| `action.type`           | Parametri                                             | Effetto                                                                                                  |
| ----------------------- | ----------------------------------------------------- | -------------------------------------------------------------------------------------------------------- |
| `addTags`               | `tagIds` e/o `newTags` (nomi, creati se non esistono) | aggiunge i tag                                                                                           |
| `removeTags`            | `tagIds`                                              | toglie i tag                                                                                             |
| `setTags`               | `tagIds`, `newTags`                                   | sostituisce tutti i tag                                                                                  |
| `addToChannel`          | `channelId`, `position: start\|end`, `durationMs?`    | aggiunge le slide al canale nell'ordine corrente della lista                                             |
| `removeFromChannel`     | `channelId`                                           | toglie le slide da quel canale                                                                           |
| `removeFromAllChannels` | —                                                     | toglie le slide da tutti i canali                                                                        |
| `setDefaultDuration`    | `durationMs`                                          | imposta la durata predefinita delle slide                                                                |
| `setDisplay`            | `fit?`, `background?`, `position?`                    | cambia l'adattamento (solo slide `image` e `video`; le altre vengono saltate)                            |
| `duplicate`             | `suffix?` (default " (copia)")                        | duplica le slide con i loro tag                                                                          |
| `delete`                | `force?`                                              | elimina; con `force` le toglie prima dai canali; le slide incluse in composizioni vengono sempre saltate |

## Tag

| Metodo | Path                   | Ruolo | Note                                                                               |
| ------ | ---------------------- | ----- | ---------------------------------------------------------------------------------- |
| GET    | `/api/tags`            | V     | lista con `slideCount`                                                             |
| GET    | `/api/tags/suggest?q=` | V     | autocompletamento (max 10)                                                         |
| POST   | `/api/tags`            | E     | `{ name, color? }`                                                                 |
| PATCH  | `/api/tags/:id`        | E     | rinomina o cambia colore; se il nuovo nome esiste già risponde `409` (usare merge) |
| POST   | `/api/tags/:id/merge`  | E     | `{ intoTagId }`: sposta tutte le slide sul tag di destinazione ed elimina questo   |
| DELETE | `/api/tags/:id`        | E     | toglie il tag dalle slide e lo elimina                                             |
| POST   | `/api/tags/bulk`       | E     | azioni: `delete`, `merge` (`intoTagId`)                                            |

## Importazioni

Vedi [13](13-importazioni.md) per il flusso completo.

| Metodo | Path                      | Ruolo | Note                                                                                            |
| ------ | ------------------------- | ----- | ----------------------------------------------------------------------------------------------- |
| GET    | `/api/imports`            | V     | lista                                                                                           |
| POST   | `/api/imports`            | E     | `{ kind: "pdf" \| "images", name?, options }` → crea l'importazione in stato `uploading`        |
| POST   | `/api/imports/:id/files`  | E     | `multipart`, uno o più file; chiamabile più volte (il client carica in parallelo, 3 alla volta) |
| POST   | `/api/imports/:id/start`  | E     | chiude il caricamento e mette l'importazione in coda                                            |
| GET    | `/api/imports/:id`        | V     | stato, contatori, errori, slide create                                                          |
| POST   | `/api/imports/:id/cancel` | E     | interrompe; ciò che è già stato creato resta                                                    |
| DELETE | `/api/imports/:id`        | E     | `?deleteContent=true` elimina anche slide e media creati (saltando quelli in uso)               |

L'avanzamento arriva alla dashboard via WebSocket (`import:progress`).

## Canali

| Metodo | Path                      | Ruolo | Note                                                                                                         |
| ------ | ------------------------- | ----- | ------------------------------------------------------------------------------------------------------------ |
| GET    | `/api/channels`           | V     | lista                                                                                                        |
| POST   | `/api/channels`           | E     |                                                                                                              |
| GET    | `/api/channels/:id`       | V     | include tutti gli elementi ordinati con la durata effettiva                                                  |
| PUT    | `/api/channels/:id`       | E     | metadati e `layout_options`                                                                                  |
| PUT    | `/api/channels/:id/items` | E     | sostituisce l'elenco intero `[{ id?, slideId, durationMs, isEnabled, validFrom, validTo }]` nell'ordine dato |

Le azioni sugli elementi (durata a tutte o alle selezionate, attiva/disattiva, rimuovi) avvengono nell'editor del canale sulla copia locale; il salvataggio invia l'elenco completo con `PUT /items`.
| POST | `/api/channels/:id/duplicate` | E | |
| DELETE | `/api/channels/:id` | E | |
| POST | `/api/channels/bulk` | E | azioni: `delete`, `duplicate`, `setLayout` |
| GET | `/api/channels/:id/preview-manifest` | V | manifest di un canale da solo, per l'anteprima |

## Schermi

| Metodo | Path                              | Ruolo | Note                                                                                     |
| ------ | --------------------------------- | ----- | ---------------------------------------------------------------------------------------- |
| GET    | `/api/screens`                    | V     | lista; include `status` (`online`/`offline`) e `currentChannel`                          |
| POST   | `/api/screens`                    | E     | genera `public_key`                                                                      |
| GET    | `/api/screens/:id`                | V     |                                                                                          |
| PUT    | `/api/screens/:id`                | E     |                                                                                          |
| GET    | `/api/screens/:id/manifest`       | V     | manifest dello schermo per l'anteprima in dashboard (non registra il player come online) |
| POST   | `/api/screens/:id/regenerate-key` | A     | il vecchio URL smette di funzionare; i player collegati ricevono `screen:revoked`        |
| POST   | `/api/screens/:id/commands`       | E     | `{ command: "reload" \| "identify" \| "next" \| "prev" }` inoltrato via WebSocket        |
| DELETE | `/api/screens/:id`                | E     |                                                                                          |
| POST   | `/api/screens/bulk`               | E     | azioni: `setDefaultChannel`, `command`, `delete`                                         |

## Programmazione

| Metodo | Path                                  | Ruolo | Note                                                                         |
| ------ | ------------------------------------- | ----- | ---------------------------------------------------------------------------- |
| GET    | `/api/schedules`                      | V     | lista (filtrabile per schermo)                                               |
| GET    | `/api/schedules/:id`                  | V     |                                                                              |
| GET    | `/api/schedules/upcoming?hours=24`    | V     | prossimi cambi di canale di tutti gli schermi (dashboard)                    |
| POST   | `/api/screens/:id/schedules`          | E     |                                                                              |
| PUT    | `/api/schedules/:id`                  | E     |                                                                              |
| DELETE | `/api/schedules/:id`                  | E     |                                                                              |
| POST   | `/api/schedules/bulk`                 | E     | azioni: `enable`, `disable`, `delete`                                        |
| GET    | `/api/screens/:id/timeline?from=&to=` | V     | sequenza calcolata `[{ from, to, channelId, scheduleId }]` per il calendario |

## Dashboard e impostazioni

| Metodo | Path             | Ruolo                                                   |
| ------ | ---------------- | ------------------------------------------------------- |
| GET    | `/api/stats`     | V — conteggi, schermi online, spazio occupato dai media |
| GET    | `/api/settings`  | V                                                       |
| PUT    | `/api/settings`  | A                                                       |
| GET    | `/api/audit-log` | A — lista                                               |

## Contatori

Endpoint della dashboard (`/api/counters…`), della pagina degli operatori (`/api/call/:token…`) e WebSocket `/api/ws/call`: vedi [14](14-contatori.md#api).

## Dati dei widget

I widget che usano dati esterni (meteo, RSS, WordPress) non chiamano mai i servizi esterni direttamente: il server li scarica, li mette in cache e li distribuisce. Così 50 schermi non fanno 50 chiamate alla stessa API e non ci sono problemi di CORS.

- **Player**: riceve i dati via WebSocket (`widget:data`), senza fare richieste. Vedi sotto.
- **Dashboard** (anteprime, editor): `GET /api/widgets/data/:source?<parametri>` (ruolo V), stessa risposta e stessa cache.

| `source`    | Parametri                                          | Origine            | Aggiornamento di default |
| ----------- | -------------------------------------------------- | ------------------ | ------------------------ |
| `weather`   | `lat`, `lon`, `units`                              | Open-Meteo         | 15 min                   |
| `feed`      | `url`, `maxItems`                                  | RSS/Atom           | 10 min                   |
| `wordpress` | `site`, `count`, `categories?`, `tags?`, `search?` | WordPress REST API | 10 min                   |

Altri endpoint per l'editor (ruolo E):

| Metodo | Path                                      | Note                                                                                                                                   |
| ------ | ----------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------- |
| GET    | `/api/widgets/geocode?q=`                 | Ricerca di località (Open-Meteo geocoding) → `[{ name, lat, lon }]`                                                                    |
| GET    | `/api/widgets/wordpress/categories?site=` | Categorie del sito → `[{ id, name, count }]`                                                                                           |
| GET    | `/api/widgets/check-frame?url=`           | La pagina può stare in una slide "pagina web"? → `{ reachable, status, embeddable, reason }` (X-Frame-Options e CSP `frame-ancestors`) |

**Cache delle sorgenti.** Una sorgente è identificata da tipo + parametri (`dataSourceKey`, in `shared/`). Il server la scarica alla prima richiesta (più richieste contemporanee ne fanno una sola) e la tiene in cache per il suo intervallo; la riscarica solo se qualche player connesso la usa, e invia `widget:data` solo se i dati sono cambiati. In caso di errore tiene i dati precedenti e riprova dopo 2 minuti. Le sorgenti non più usate escono dalla cache.

**Richieste in uscita.** Solo `http(s)`; l'IP risolto dal DNS viene controllato a ogni connessione e i redirect (massimo 5) si seguono a mano, ricontrollando ogni destinazione: sono bloccati gli indirizzi privati, locali e riservati (anti-SSRF, anche contro il DNS rebinding). Timeout di 10 s e risposta massima di 5 MB. Per i test con servizi in rete locale si può impostare `OUTBOUND_ALLOW_PRIVATE=true` (vedi [01](01-architettura.md)).

## API REST del player

Autenticate dalla `public_key` dello schermo, senza sessione.

| Metodo | Path                        | Note                                                                                                                                                                      |
| ------ | --------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| GET    | `/api/player/:key/manifest` | manifest completo (vedi [06](06-schermi-player.md)); supporta `ETag`/`If-None-Match`. Viene chiamato **solo** all'avvio e quando il WebSocket segnala una nuova versione. |

Chiave inesistente o revocata → `404`; il player mostra la schermata "Schermo non configurato".

## WebSocket del player — `/api/ws/player?key=<public_key>`

### Connessione e presenza

- Il server invia un **ping** di protocollo WebSocket ogni 30 s; il browser risponde automaticamente con il pong. Nessun heartbeat applicativo.
- Uno schermo è online finché la connessione è aperta e risponde ai ping; dopo 2 ping senza risposta il server chiude la connessione e lo segna offline.
- `last_seen_at` viene aggiornato sui pong, scrivendo nel database al massimo una volta al minuto.

### Messaggi player → server

| `type`   | Payload                                                                             | Quando                                                         |
| -------- | ----------------------------------------------------------------------------------- | -------------------------------------------------------------- |
| `hello`  | `{ playerVersion, userAgent, viewport: { w, h }, manifestVersion \| null, sentAt }` | subito dopo la connessione                                     |
| `status` | `{ channelId, slideId }`                                                            | a ogni cambio di canale o di slide (al massimo uno al secondo) |
| `error`  | `{ message, slideId? }`                                                             | errori di riproduzione                                         |

### Messaggi server → player

| `type`             | Payload                           | Azione del player                                                                                                                                 |
| ------------------ | --------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| `welcome`          | `{ serverTime, manifestVersion }` | calcola lo scarto tra il proprio orologio e quello del server; se `manifestVersion` è diverso dalla versione che ha, scarica il manifest via REST |
| `manifest:updated` | `{ version }`                     | scarica il manifest via REST                                                                                                                      |
| `widget:data`      | `{ key, data, fetchedAt }`        | aggiorna i widget che usano quella sorgente                                                                                                       |
| `command`          | `{ command }`                     | `reload`, `identify`, `next`, `prev`                                                                                                              |
| `time:sync`        | `{ serverTime }`                  | ricalcola lo scarto (ogni 6 ore)                                                                                                                  |
| `screen:revoked`   | —                                 | torna alla schermata "non configurato"                                                                                                            |

### Dati dei widget

- Il manifest elenca le sorgenti di dati usate dai widget dello schermo (`dataSources`, con una chiave calcolata in modo deterministico da tipo + parametri, funzione in `shared/`).
- Dopo il `welcome` e a ogni nuovo manifest il server invia subito i dati in cache per quelle sorgenti, poi un nuovo `widget:data` solo quando i dati cambiano.
- Il server aggiorna una sorgente solo finché almeno uno schermo collegato la usa. Se l'aggiornamento fallisce tiene i dati precedenti.

### Riconnessione

Backoff esponenziale con variazione casuale (1 s → max 60 s). Alla riconnessione il `hello`/`welcome` confronta la versione del manifest, così gli aggiornamenti persi durante la disconnessione vengono recuperati senza polling.

## WebSocket della dashboard — `/api/ws/admin`

Autenticato dal cookie.

| `type`            | Payload                                                         | Uso                                                                                                          |
| ----------------- | --------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------ |
| `screen:status`   | `{ screenId, online, lastSeenAt, channelId, slideId }`          | stato degli schermi in tempo reale                                                                           |
| `import:progress` | `{ importId, status, processedItems, totalItems, failedItems }` | barre di avanzamento delle importazioni                                                                      |
| `data:changed`    | `{ entity, ids }`                                               | il client invalida le query interessate (TanStack Query), così le liste aperte da altri utenti si aggiornano |
| `notification`    | `{ level, message, link? }`                                     | campanella della topbar (es. schermo offline, importazione completata)                                       |

## Propagazione degli aggiornamenti

A ogni scrittura su slide, tag, canali, elementi dei canali, schermi o programmazioni (anche bulk e importazioni) il server:

1. calcola gli schermi interessati (slide → `slide_refs` risalendo → `channel_slides` → canali → `schedules`/`default_channel_id` → schermi);
2. ricalcola la versione del manifest di quegli schermi (hash del contenuto);
3. invia `manifest:updated` ai player collegati, raggruppando le modifiche ravvicinate (debounce 1 s);
4. invia `data:changed` alla dashboard.

Una modifica del fuso orario globale (`settings.timezone`) interessa **tutti** gli schermi.
