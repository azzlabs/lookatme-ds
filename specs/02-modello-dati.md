# 02 — Modello dati

## Convenzioni

- Database SQLite in `DATA_DIR/database.sqlite`, `PRAGMA journal_mode=WAL`, `PRAGMA foreign_keys=ON`.
- Chiavi primarie `id INTEGER PRIMARY KEY AUTOINCREMENT`. Dove serve un identificativo pubblico e non indovinabile c'è un campo separato (es. `screens.public_key`).
- Date e ore come `INTEGER` in millisecondi epoch UTC (`*_at`). Le ore del giorno nelle programmazioni sono `TEXT` `HH:MM` nel fuso orario globale (`settings.timezone`).
- Le configurazioni con struttura variabile (config delle slide, opzioni del layout) sono `TEXT` JSON con `CHECK (json_valid(...))`. La loro struttura è definita da schemi zod in `shared/` e validata dal server a ogni scrittura.
- Ogni tabella principale ha `created_at`, `updated_at`, `created_by` (FK utenti, `ON DELETE SET NULL`).
- **Ricerca**: al database viene registrata una funzione SQL `normalize(text)` (minuscolo + rimozione degli accenti) e le tabelle cercabili hanno una colonna `search_text` calcolata dal server a ogni scrittura (es. per le slide: nome + nomi dei tag). La ricerca usa `search_text LIKE '%' || normalize(?) || '%'`. ⏭ Fase 2: indici FTS5 se i volumi lo richiedono.
- Indici su tutte le colonne usate per filtri e ordinamenti delle liste (vedi [03](03-api-server.md#liste-paginazione-ricerca-filtri-ordinamento)).

## Diagramma delle relazioni

```
users ─┬─< sessions
       └─< audit_log

imports ─┬─< media                       (media creati da un'importazione)
         ├─< slides                      (slide create da un'importazione)
         └── tags                        (tag assegnato all'importazione)

tags ──< slide_tags >── slides

media ──< slide_media >── slides

slides ─┬─< channel_slides >── channels ─┬─< schedules >── screens
        └─< slide_refs (composizione → slide incluse)
                                          └─< screens.default_channel_id
```

## Tabelle

### `users`

| Campo                  | Tipo                       | Note                                          |
| ---------------------- | -------------------------- | --------------------------------------------- |
| id                     | INTEGER PK                 |                                               |
| email                  | TEXT UNIQUE NOT NULL       | salvata in minuscolo                          |
| name                   | TEXT NOT NULL              |                                               |
| password_hash          | TEXT NOT NULL              | argon2id                                      |
| role                   | TEXT NOT NULL              | `admin` \| `editor` \| `viewer`               |
| is_active              | INTEGER NOT NULL DEFAULT 1 | gli utenti disattivati non possono accedere   |
| must_change_password   | INTEGER NOT NULL DEFAULT 0 | impostato quando un admin resetta la password |
| last_login_at          | INTEGER                    |                                               |
| search_text            | TEXT                       | nome + email                                  |
| created_at, updated_at | INTEGER                    |                                               |

### `sessions`

| Campo        | Tipo                                 | Note                                                                                                 |
| ------------ | ------------------------------------ | ---------------------------------------------------------------------------------------------------- |
| id           | TEXT PK                              | sha256 (hex) del token del cookie: il token in chiaro (32 byte casuali, base64url) non viene salvato |
| remember     | INTEGER NOT NULL DEFAULT 0           | "Ricordami": durata 30 giorni invece di 12 ore                                                       |
| last_used_at | INTEGER NOT NULL                     | aggiornato al massimo una volta al minuto                                                            |
| user_id      | INTEGER FK → users ON DELETE CASCADE |                                                                                                      |
| expires_at   | INTEGER NOT NULL                     |                                                                                                      |
| ip           | TEXT                                 |                                                                                                      |
| user_agent   | TEXT                                 |                                                                                                      |
| created_at   | INTEGER                              |                                                                                                      |

### `media`

| Campo                              | Tipo                                    | Note                                             |
| ---------------------------------- | --------------------------------------- | ------------------------------------------------ |
| id                                 | INTEGER PK                              |                                                  |
| uid                                | TEXT UNIQUE NOT NULL                    | UUID v4, usato nel nome del file e negli URL     |
| kind                               | TEXT NOT NULL                           | `image` \| `video`                               |
| original_name                      | TEXT NOT NULL                           | per le pagine dei PDF: `<nome pdf> — p. <n>`     |
| mime                               | TEXT NOT NULL                           |                                                  |
| size_bytes                         | INTEGER NOT NULL                        |                                                  |
| width, height                      | INTEGER                                 |                                                  |
| duration_ms                        | INTEGER                                 | solo video                                       |
| checksum                           | TEXT NOT NULL                           | sha256, per non salvare due volte lo stesso file |
| file_path                          | TEXT NOT NULL                           | relativo a `DATA_DIR/media`                      |
| thumb_path                         | TEXT                                    | relativo a `DATA_DIR/thumbs`                     |
| import_id                          | INTEGER FK → imports ON DELETE SET NULL | importazione che lo ha creato                    |
| search_text                        | TEXT                                    |                                                  |
| created_by, created_at, updated_at |                                         |                                                  |

### `slides`

| Campo                              | Tipo                                    | Note                                                                 |
| ---------------------------------- | --------------------------------------- | -------------------------------------------------------------------- |
| id                                 | INTEGER PK                              |                                                                      |
| name                               | TEXT NOT NULL                           |                                                                      |
| type                               | TEXT NOT NULL                           | `image` \| `video` \| `widget` \| `frame` \| `composition`           |
| config                             | TEXT JSON NOT NULL                      | struttura per tipo, vedi [08](08-slide.md)                           |
| default_duration_ms                | INTEGER NOT NULL DEFAULT 10000          | usato quando l'elemento del canale non specifica una durata          |
| thumb_path                         | TEXT                                    |                                                                      |
| import_id                          | INTEGER FK → imports ON DELETE SET NULL | importazione che l'ha creata                                         |
| search_text                        | TEXT                                    | nome + nomi dei tag; aggiornato anche quando un tag viene rinominato |
| created_by, created_at, updated_at |                                         |                                                                      |

### `tags`

| Campo                              | Tipo                                | Note                                              |
| ---------------------------------- | ----------------------------------- | ------------------------------------------------- |
| id                                 | INTEGER PK                          |                                                   |
| name                               | TEXT NOT NULL UNIQUE COLLATE NOCASE | max 50 caratteri, spazi iniziali/finali rimossi   |
| color                              | TEXT                                | colore del badge; se NULL viene derivato dal nome |
| created_by, created_at, updated_at |                                     |                                                   |

### `slide_tags`

| Campo                 | Tipo                                  |
| --------------------- | ------------------------------------- |
| slide_id              | INTEGER FK → slides ON DELETE CASCADE |
| tag_id                | INTEGER FK → tags ON DELETE CASCADE   |
| PK (slide_id, tag_id) | indice anche su (tag_id, slide_id)    |

> ⏭ Fase 2: tag anche su media e canali (`media_tags`, `channel_tags`) con la stessa tabella `tags`.

### `imports`

Un'operazione di importazione massiva (PDF o immagini) che crea media e slide. Vedi [13](13-importazioni.md).

| Campo                   | Tipo                                 | Note                                                                                                         |
| ----------------------- | ------------------------------------ | ------------------------------------------------------------------------------------------------------------ |
| id                      | INTEGER PK                           |                                                                                                              |
| kind                    | TEXT NOT NULL                        | `pdf` \| `images`                                                                                            |
| name                    | TEXT NOT NULL                        | nome del PDF o etichetta del caricamento                                                                     |
| status                  | TEXT NOT NULL                        | `uploading` \| `queued` \| `processing` \| `completed` \| `completed_with_errors` \| `failed` \| `cancelled` |
| tag_id                  | INTEGER FK → tags ON DELETE SET NULL | tag assegnato a tutte le slide create                                                                        |
| options                 | TEXT JSON NOT NULL                   | opzioni scelte (durata, adattamento, canale, pagine, risoluzione, ...)                                       |
| file_order              | TEXT JSON                            | solo importazioni di immagini: ordine dei file scelto dall'utente (nomi salvati su disco)                    |
| total_items             | INTEGER NOT NULL DEFAULT 0           | pagine o file da elaborare                                                                                   |
| processed_items         | INTEGER NOT NULL DEFAULT 0           |                                                                                                              |
| failed_items            | INTEGER NOT NULL DEFAULT 0           |                                                                                                              |
| errors                  | TEXT JSON                            | `[{ item, message }]`                                                                                        |
| created_by, created_at  |                                      |                                                                                                              |
| started_at, finished_at | INTEGER                              |                                                                                                              |

### `slide_media`

Indice delle dipendenze slide → media, ricalcolato a ogni salvataggio della slide. Serve a impedire la cancellazione di un media in uso e a mostrare "usato in".

| Campo                   | Tipo                                  |
| ----------------------- | ------------------------------------- |
| slide_id                | INTEGER FK → slides ON DELETE CASCADE |
| media_id                | INTEGER FK → media ON DELETE RESTRICT |
| PK (slide_id, media_id) |                                       |

### `slide_refs`

Indice delle slide incluse in una composizione (livelli di tipo `slide`). Serve per il rilevamento dei cicli e per propagare gli aggiornamenti.

| Campo                       | Tipo                                   |
| --------------------------- | -------------------------------------- |
| slide_id                    | INTEGER FK → slides ON DELETE CASCADE  |
| ref_slide_id                | INTEGER FK → slides ON DELETE RESTRICT |
| count                       | INTEGER — livelli che la includono     |
| PK (slide_id, ref_slide_id) |                                        |

Eliminando una slide inclusa (con `force`) il server toglie prima i livelli che la includono dalle composizioni, poi la slide.

### `channels`

| Campo                              | Tipo                 | Note                                |
| ---------------------------------- | -------------------- | ----------------------------------- |
| id                                 | INTEGER PK           |                                     |
| name                               | TEXT NOT NULL        |                                     |
| slug                               | TEXT UNIQUE NOT NULL |                                     |
| description                        | TEXT                 |                                     |
| layout                             | TEXT NOT NULL        | `slideshow` \| `scroll` \| `grid`   |
| layout_options                     | TEXT JSON NOT NULL   | vedi [07](07-canali.md)             |
| background                         | TEXT                 | colore CSS mostrato dietro le slide |
| search_text                        | TEXT                 |                                     |
| created_by, created_at, updated_at |                      |                                     |

### `channel_slides`

| Campo                | Tipo                                    | Note                                                               |
| -------------------- | --------------------------------------- | ------------------------------------------------------------------ |
| id                   | INTEGER PK                              | una slide può comparire più volte nello stesso canale              |
| channel_id           | INTEGER FK → channels ON DELETE CASCADE |                                                                    |
| slide_id             | INTEGER FK → slides ON DELETE RESTRICT  |                                                                    |
| position             | INTEGER NOT NULL                        | ordinamento                                                        |
| duration_ms          | INTEGER                                 | durata di questo elemento; NULL = usa `slides.default_duration_ms` |
| is_enabled           | INTEGER NOT NULL DEFAULT 1              |                                                                    |
| valid_from, valid_to | INTEGER                                 | finestra di validità opzionale (es. promo fino a una data)         |

### `screens`

| Campo                              | Tipo                                     | Note                                                                                            |
| ---------------------------------- | ---------------------------------------- | ----------------------------------------------------------------------------------------------- |
| id                                 | INTEGER PK                               |                                                                                                 |
| name                               | TEXT NOT NULL                            |                                                                                                 |
| slug                               | TEXT UNIQUE NOT NULL                     |                                                                                                 |
| location                           | TEXT                                     | descrizione libera (es. "Reception piano terra")                                                |
| public_key                         | TEXT UNIQUE NOT NULL                     | 24 byte casuali base64url; usata nell'URL `/play/<public_key>`; rigenerabile                    |
| width, height                      | INTEGER NOT NULL DEFAULT 1920 / 1080     | risoluzione di riferimento                                                                      |
| orientation                        | TEXT NOT NULL DEFAULT 'landscape'        | `landscape` \| `portrait` \| `landscape-flipped` \| `portrait-flipped`; il player ruota via CSS |
| default_channel_id                 | INTEGER FK → channels ON DELETE SET NULL | canale quando nessuna programmazione è attiva                                                   |
| last_seen_at                       | INTEGER                                  | ultimo pong ricevuto sul WebSocket (scritto al massimo una volta al minuto)                     |
| last_ip                            | TEXT                                     |                                                                                                 |
| player_info                        | TEXT JSON                                | user agent, risoluzione reale, versione del player                                              |
| search_text                        | TEXT                                     | nome + slug + posizione                                                                         |
| created_by, created_at, updated_at |                                          |                                                                                                 |

### `schedules`

| Campo                              | Tipo                                    | Note                                                                                           |
| ---------------------------------- | --------------------------------------- | ---------------------------------------------------------------------------------------------- |
| id                                 | INTEGER PK                              |                                                                                                |
| screen_id                          | INTEGER FK → screens ON DELETE CASCADE  |                                                                                                |
| channel_id                         | INTEGER FK → channels ON DELETE CASCADE |                                                                                                |
| name                               | TEXT                                    |                                                                                                |
| priority                           | INTEGER NOT NULL DEFAULT 0              | vince la più alta                                                                              |
| days_of_week                       | INTEGER NOT NULL DEFAULT 127            | bitmask lun=1 … dom=64                                                                         |
| start_time, end_time               | TEXT                                    | `HH:MM`; NULL = tutto il giorno; se `end_time < start_time` la fascia attraversa la mezzanotte |
| start_date, end_date               | TEXT                                    | `YYYY-MM-DD`, estremi inclusi; NULL = senza limite                                             |
| is_enabled                         | INTEGER NOT NULL DEFAULT 1              |                                                                                                |
| search_text                        | TEXT                                    | nome + nome del canale                                                                         |
| created_by, created_at, updated_at |                                         |                                                                                                |

> ⏭ Fase 2: programmazioni su **gruppi di schermi** (tabella `screen_groups` + `screen_group_members`, `schedules.screen_group_id` in alternativa a `screen_id`).

### `settings`

| Campo | Tipo               | Note                                                                                                                       |
| ----- | ------------------ | -------------------------------------------------------------------------------------------------------------------------- |
| key   | TEXT PK            | es. `timezone` (IANA, es. `Europe/Rome`: unico fuso orario per tutti gli schermi), `site_name`, `weather_default_location` |
| value | TEXT JSON NOT NULL |                                                                                                                            |

### `audit_log`

| Campo      | Tipo                                  | Note                                                                                       |
| ---------- | ------------------------------------- | ------------------------------------------------------------------------------------------ |
| id         | INTEGER PK                            |                                                                                            |
| user_id    | INTEGER FK → users ON DELETE SET NULL |                                                                                            |
| action     | TEXT NOT NULL                         | `create` \| `update` \| `delete` \| `bulk` \| `import` \| `login` \| `login_failed` \| ... |
| entity     | TEXT                                  | `slide`, `channel`, ...                                                                    |
| entity_id  | INTEGER                               | NULL per le azioni bulk                                                                    |
| details    | TEXT JSON                             | per le azioni bulk: azione, parametri e id coinvolti                                       |
| created_at | INTEGER                               |                                                                                            |

### `counters`, `counter_calls`

Contatori "chiama numero" e storico delle chiamate: vedi [14](14-contatori.md#dati).

## Regole di integrità

- Non si può eliminare un **media** usato da una slide (`RESTRICT` su `slide_media`): l'API restituisce `409` con l'elenco delle slide che lo usano.
- Non si può eliminare una **slide** usata in un canale o in una composizione: `409` con l'elenco degli utilizzi. La UI offre "rimuovi da tutti i canali ed elimina" (non possibile se la slide è inclusa in una composizione).
- Eliminando un **canale** si eliminano le sue programmazioni; gli schermi che lo avevano come default restano senza canale (`SET NULL`).
- Eliminando un **tag** lo si toglie da tutte le slide; le slide restano.
- Eliminando un'**importazione** si cancella solo il suo record, a meno che si scelga "elimina anche slide e media creati" (vedi [13](13-importazioni.md)).
- Le **composizioni** non possono contenere cicli (A include B che include A). Il server verifica con una visita del grafo `slide_refs` prima di salvare. Profondità massima di annidamento: 3.
