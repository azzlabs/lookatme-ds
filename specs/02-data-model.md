# 02 — Data model

## Conventions

- SQLite database in `DATA_DIR/database.sqlite`, `PRAGMA journal_mode=WAL`, `PRAGMA foreign_keys=ON`.
- Primary keys `id INTEGER PRIMARY KEY AUTOINCREMENT`. Where a public, unguessable identifier is needed there is a separate field (e.g. `screens.public_key`).
- Dates and times as `INTEGER` in UTC epoch milliseconds (`*_at`). Times of day in schedules are `TEXT` `HH:MM` in the global time zone (`settings.timezone`).
- Configurations with a variable structure (slide config, layout options) are JSON `TEXT` with `CHECK (json_valid(...))`. Their structure is defined by zod schemas in `shared/` and validated by the server on every write.
- Every main table has `created_at`, `updated_at`, `created_by` (FK to users, `ON DELETE SET NULL`).
- **Search**: a SQL function `normalize(text)` (lowercase + accent removal) is registered on the database, and searchable tables have a `search_text` column computed by the server on every write (e.g. for slides: name + tag names). Search uses `search_text LIKE '%' || normalize(?) || '%'`. ⏭ Phase 2: FTS5 indexes if volumes require it.
- Indexes on all columns used for list filters and sorting (see [03](03-server-api.md#lists-pagination-search-filters-sorting)).

## Relationship diagram

```
users ─┬─< sessions
       └─< audit_log

imports ─┬─< media                       (media created by an import)
         ├─< slides                      (slides created by an import)
         └── tags                        (tag assigned to the import)

tags ──< slide_tags >── slides

media ──< slide_media >── slides

slides ─┬─< channel_slides >── channels ─┬─< schedules >── screens
        └─< slide_refs (composition → included slides)
                                          └─< screens.default_channel_id
```

## Tables

### `users`

| Field                  | Type                       | Notes                                 |
| ---------------------- | -------------------------- | ------------------------------------- |
| id                     | INTEGER PK                 |                                       |
| email                  | TEXT UNIQUE NOT NULL       | stored lowercase                      |
| name                   | TEXT NOT NULL              |                                       |
| password_hash          | TEXT NOT NULL              | argon2id                              |
| role                   | TEXT NOT NULL              | `admin` \| `editor` \| `viewer`       |
| language               | TEXT NOT NULL DEFAULT 'en' | `en` \| `it`: interface language      |
| is_active              | INTEGER NOT NULL DEFAULT 1 | deactivated users cannot sign in      |
| must_change_password   | INTEGER NOT NULL DEFAULT 0 | set when an admin resets the password |
| last_login_at          | INTEGER                    |                                       |
| search_text            | TEXT                       | name + email                          |
| created_at, updated_at | INTEGER                    |                                       |

### `sessions`

| Field        | Type                                 | Notes                                                                                          |
| ------------ | ------------------------------------ | ---------------------------------------------------------------------------------------------- |
| id           | TEXT PK                              | sha256 (hex) of the cookie token: the plain token (32 random bytes, base64url) is never stored |
| remember     | INTEGER NOT NULL DEFAULT 0           | "Remember me": lasts 30 days instead of 12 hours                                               |
| last_used_at | INTEGER NOT NULL                     | updated at most once a minute                                                                  |
| user_id      | INTEGER FK → users ON DELETE CASCADE |                                                                                                |
| expires_at   | INTEGER NOT NULL                     |                                                                                                |
| ip           | TEXT                                 |                                                                                                |
| user_agent   | TEXT                                 |                                                                                                |
| created_at   | INTEGER                              |                                                                                                |

### `media`

| Field                              | Type                                    | Notes                                        |
| ---------------------------------- | --------------------------------------- | -------------------------------------------- |
| id                                 | INTEGER PK                              |                                              |
| uid                                | TEXT UNIQUE NOT NULL                    | UUID v4, used in the file name and in URLs   |
| kind                               | TEXT NOT NULL                           | `image` \| `video`                           |
| original_name                      | TEXT NOT NULL                           | for PDF pages: `<pdf name> — p. <n>`         |
| mime                               | TEXT NOT NULL                           |                                              |
| size_bytes                         | INTEGER NOT NULL                        |                                              |
| width, height                      | INTEGER                                 |                                              |
| duration_ms                        | INTEGER                                 | video only                                   |
| checksum                           | TEXT NOT NULL                           | sha256, to avoid storing the same file twice |
| file_path                          | TEXT NOT NULL                           | relative to `DATA_DIR/media`                 |
| thumb_path                         | TEXT                                    | relative to `DATA_DIR/thumbs`                |
| import_id                          | INTEGER FK → imports ON DELETE SET NULL | import that created it                       |
| search_text                        | TEXT                                    |                                              |
| created_by, created_at, updated_at |                                         |                                              |

### `slides`

| Field                              | Type                                    | Notes                                                      |
| ---------------------------------- | --------------------------------------- | ---------------------------------------------------------- |
| id                                 | INTEGER PK                              |                                                            |
| name                               | TEXT NOT NULL                           |                                                            |
| type                               | TEXT NOT NULL                           | `image` \| `video` \| `widget` \| `frame` \| `composition` |
| config                             | TEXT JSON NOT NULL                      | structure by type, see [08](08-slides.md)                  |
| default_duration_ms                | INTEGER NOT NULL DEFAULT 10000          | used when the channel item does not specify a duration     |
| thumb_path                         | TEXT                                    |                                                            |
| import_id                          | INTEGER FK → imports ON DELETE SET NULL | import that created it                                     |
| search_text                        | TEXT                                    | name + tag names; also updated when a tag is renamed       |
| created_by, created_at, updated_at |                                         |                                                            |

### `tags`

| Field                              | Type                                | Notes                                              |
| ---------------------------------- | ----------------------------------- | -------------------------------------------------- |
| id                                 | INTEGER PK                          |                                                    |
| name                               | TEXT NOT NULL UNIQUE COLLATE NOCASE | max 50 characters, leading/trailing spaces trimmed |
| color                              | TEXT                                | badge color; if NULL it is derived from the name   |
| created_by, created_at, updated_at |                                     |                                                    |

### `slide_tags`

| Field                 | Type                                  |
| --------------------- | ------------------------------------- |
| slide_id              | INTEGER FK → slides ON DELETE CASCADE |
| tag_id                | INTEGER FK → tags ON DELETE CASCADE   |
| PK (slide_id, tag_id) | index on (tag_id, slide_id) as well   |

> ⏭ Phase 2: tags on media and channels too (`media_tags`, `channel_tags`) with the same `tags` table.

### `imports`

A bulk import operation (PDF or images) that creates media and slides. See [13](13-imports.md).

| Field                   | Type                                 | Notes                                                                                                        |
| ----------------------- | ------------------------------------ | ------------------------------------------------------------------------------------------------------------ |
| id                      | INTEGER PK                           |                                                                                                              |
| kind                    | TEXT NOT NULL                        | `pdf` \| `images`                                                                                            |
| name                    | TEXT NOT NULL                        | PDF name or upload label                                                                                     |
| status                  | TEXT NOT NULL                        | `uploading` \| `queued` \| `processing` \| `completed` \| `completed_with_errors` \| `failed` \| `cancelled` |
| tag_id                  | INTEGER FK → tags ON DELETE SET NULL | tag assigned to all created slides                                                                           |
| options                 | TEXT JSON NOT NULL                   | chosen options (duration, fit, channel, pages, resolution, ...)                                              |
| file_order              | TEXT JSON                            | image imports only: the file order chosen by the user (names stored on disk)                                 |
| total_items             | INTEGER NOT NULL DEFAULT 0           | pages or files to process                                                                                    |
| processed_items         | INTEGER NOT NULL DEFAULT 0           |                                                                                                              |
| failed_items            | INTEGER NOT NULL DEFAULT 0           |                                                                                                              |
| errors                  | TEXT JSON                            | `[{ item, message }]`                                                                                        |
| created_by, created_at  |                                      |                                                                                                              |
| started_at, finished_at | INTEGER                              |                                                                                                              |

### `slide_media`

Index of slide → media dependencies, recomputed on every slide save. It is used to prevent deleting a media item in use and to show "used in".

| Field                   | Type                                  |
| ----------------------- | ------------------------------------- |
| slide_id                | INTEGER FK → slides ON DELETE CASCADE |
| media_id                | INTEGER FK → media ON DELETE RESTRICT |
| PK (slide_id, media_id) |                                       |

### `slide_refs`

Index of the slides included in a composition (layers of type `slide`). It is used for cycle detection and to propagate updates.

| Field                       | Type                                   |
| --------------------------- | -------------------------------------- |
| slide_id                    | INTEGER FK → slides ON DELETE CASCADE  |
| ref_slide_id                | INTEGER FK → slides ON DELETE RESTRICT |
| count                       | INTEGER — layers that include it       |
| PK (slide_id, ref_slide_id) |                                        |

When an included slide is deleted (with `force`) the server first removes the layers that include it from the compositions, then the slide.

### `channels`

| Field                              | Type                 | Notes                             |
| ---------------------------------- | -------------------- | --------------------------------- |
| id                                 | INTEGER PK           |                                   |
| name                               | TEXT NOT NULL        |                                   |
| slug                               | TEXT UNIQUE NOT NULL |                                   |
| description                        | TEXT                 |                                   |
| layout                             | TEXT NOT NULL        | `slideshow` \| `scroll` \| `grid` |
| layout_options                     | TEXT JSON NOT NULL   | see [07](07-channels.md)          |
| background                         | TEXT                 | CSS color shown behind the slides |
| search_text                        | TEXT                 |                                   |
| created_by, created_at, updated_at |                      |                                   |

### `channel_slides`

| Field                | Type                                    | Notes                                                          |
| -------------------- | --------------------------------------- | -------------------------------------------------------------- |
| id                   | INTEGER PK                              | a slide can appear more than once in the same channel          |
| channel_id           | INTEGER FK → channels ON DELETE CASCADE |                                                                |
| slide_id             | INTEGER FK → slides ON DELETE RESTRICT  |                                                                |
| position             | INTEGER NOT NULL                        | ordering                                                       |
| duration_ms          | INTEGER                                 | duration of this item; NULL = use `slides.default_duration_ms` |
| is_enabled           | INTEGER NOT NULL DEFAULT 1              |                                                                |
| valid_from, valid_to | INTEGER                                 | optional validity window (e.g. a promo until a given date)     |

### `screens`

| Field                              | Type                                     | Notes                                                                                              |
| ---------------------------------- | ---------------------------------------- | -------------------------------------------------------------------------------------------------- |
| id                                 | INTEGER PK                               |                                                                                                    |
| name                               | TEXT NOT NULL                            |                                                                                                    |
| slug                               | TEXT UNIQUE NOT NULL                     |                                                                                                    |
| location                           | TEXT                                     | free description (e.g. "Ground floor reception")                                                   |
| public_key                         | TEXT UNIQUE NOT NULL                     | 24 random bytes, base64url; used in the URL `/play/<public_key>`; regenerable                      |
| width, height                      | INTEGER NOT NULL DEFAULT 1920 / 1080     | reference resolution                                                                               |
| orientation                        | TEXT NOT NULL DEFAULT 'landscape'        | `landscape` \| `portrait` \| `landscape-flipped` \| `portrait-flipped`; the player rotates via CSS |
| default_channel_id                 | INTEGER FK → channels ON DELETE SET NULL | channel when no schedule is active                                                                 |
| last_seen_at                       | INTEGER                                  | last pong received on the WebSocket (written at most once a minute)                                |
| last_ip                            | TEXT                                     |                                                                                                    |
| player_info                        | TEXT JSON                                | user agent, actual resolution, player version                                                      |
| search_text                        | TEXT                                     | name + slug + location                                                                             |
| created_by, created_at, updated_at |                                          |                                                                                                    |

### `schedules`

| Field                              | Type                                    | Notes                                                                           |
| ---------------------------------- | --------------------------------------- | ------------------------------------------------------------------------------- |
| id                                 | INTEGER PK                              |                                                                                 |
| screen_id                          | INTEGER FK → screens ON DELETE CASCADE  |                                                                                 |
| channel_id                         | INTEGER FK → channels ON DELETE CASCADE |                                                                                 |
| name                               | TEXT                                    |                                                                                 |
| priority                           | INTEGER NOT NULL DEFAULT 0              | the highest wins                                                                |
| days_of_week                       | INTEGER NOT NULL DEFAULT 127            | bitmask Mon=1 … Sun=64                                                          |
| start_time, end_time               | TEXT                                    | `HH:MM`; NULL = all day; if `end_time < start_time` the window crosses midnight |
| start_date, end_date               | TEXT                                    | `YYYY-MM-DD`, bounds inclusive; NULL = unbounded                                |
| is_enabled                         | INTEGER NOT NULL DEFAULT 1              |                                                                                 |
| search_text                        | TEXT                                    | name + channel name                                                             |
| created_by, created_at, updated_at |                                         |                                                                                 |

> ⏭ Phase 2: schedules on **screen groups** (`screen_groups` + `screen_group_members` tables, `schedules.screen_group_id` as an alternative to `screen_id`).

### `settings`

| Field | Type               | Notes                                                                                                                                                                                             |
| ----- | ------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| key   | TEXT PK            | e.g. `timezone` (IANA, e.g. `Europe/Rome`: a single time zone for all screens), `site_name`, `screen_language` (`en` \| `it`: language of players and operator pages), `weather_default_location` |
| value | TEXT JSON NOT NULL |                                                                                                                                                                                                   |

### `audit_log`

| Field      | Type                                  | Notes                                                                                      |
| ---------- | ------------------------------------- | ------------------------------------------------------------------------------------------ |
| id         | INTEGER PK                            |                                                                                            |
| user_id    | INTEGER FK → users ON DELETE SET NULL |                                                                                            |
| action     | TEXT NOT NULL                         | `create` \| `update` \| `delete` \| `bulk` \| `import` \| `login` \| `login_failed` \| ... |
| entity     | TEXT                                  | `slide`, `channel`, ...                                                                    |
| entity_id  | INTEGER                               | NULL for bulk actions                                                                      |
| details    | TEXT JSON                             | for bulk actions: action, parameters and affected ids                                      |
| created_at | INTEGER                               |                                                                                            |

### `counters`, `counter_calls`

"Call number" counters and call history: see [14](14-counters.md#data).

## Integrity rules

- A **media** item used by a slide cannot be deleted (`RESTRICT` on `slide_media`): the API returns `409` with the list of slides using it.
- A **slide** used in a channel or in a composition cannot be deleted: `409` with the list of usages. The UI offers "remove from all channels and delete" (not possible if the slide is included in a composition).
- Deleting a **channel** deletes its schedules; screens that had it as default are left without a channel (`SET NULL`).
- Deleting a **tag** removes it from all slides; the slides remain.
- Deleting an **import** only deletes its record, unless "also delete the created slides and media" is chosen (see [13](13-imports.md)).
- **Compositions** cannot contain cycles (A includes B which includes A). The server checks with a traversal of the `slide_refs` graph before saving. Maximum nesting depth: 3.
