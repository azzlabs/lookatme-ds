# 03 — Server API

## Principle: REST for data, WebSocket for realtime

- **REST** (`/api/*`) for all reads and writes: dashboard, manifest download by the player, uploads.
- **WebSocket** only for what must arrive _when it happens_, without anyone asking: update notifications, commands to screens, screen status, widget data, import progress.
- **No polling**: neither the player nor the dashboard queries the server at regular intervals. The player makes a REST request only when the WebSocket tells it there is something new (or when it reconnects and finds out it is behind).

## General conventions

- Base path: `/api`. All requests and responses are JSON, except uploads and files.
- Dashboard authentication with the `lam_sid` session cookie (`HttpOnly`, `SameSite=Lax`, `Secure` in production). See [04](04-users-authentication.md).
- CSRF protection: requests that modify data must carry the `X-Requested-With: lookatme` header (the client always adds it); together with `SameSite=Lax` this is enough to block requests from other sites.
- Input validation with zod; schemas in `shared/`.
- Error messages in the user's language (`users.language`); without a session, the language of `Accept-Language`; otherwise English. Validation details (`details`) are translated too.
- Errors in a single format:

```json
{ "error": { "code": "VALIDATION_ERROR", "message": "Readable text", "details": {} } }
```

| HTTP | `code`                | When                                             |
| ---- | --------------------- | ------------------------------------------------ |
| 400  | `VALIDATION_ERROR`    | invalid input (`details` = errors per field)     |
| 401  | `UNAUTHENTICATED`     | session missing or expired                       |
| 403  | `FORBIDDEN`           | insufficient role                                |
| 404  | `NOT_FOUND`           |                                                  |
| 409  | `CONFLICT` / `IN_USE` | duplicate slug, entity in use (`details.usedBy`) |
| 413  | `PAYLOAD_TOO_LARGE`   | upload too large                                 |
| 429  | `RATE_LIMITED`        | too many login attempts                          |

Permissions: **V** = viewer, **E** = editor, **A** = admin. Each role includes the permissions of the previous ones.

## Lists: pagination, search, filters, sorting

**All** lists exposed by the API are paginated, searchable, filterable and sortable server-side, with the same parameters:

| Parameter     | Example                                       | Notes                                                                 |
| ------------- | --------------------------------------------- | --------------------------------------------------------------------- |
| `page`        | `1`                                           | from 1                                                                |
| `pageSize`    | `25`                                          | allowed values 10, 25, 50, 100                                        |
| `q`           | `christmas promo`                             | text search, case- and accent-insensitive, on the fields listed below |
| `sort`        | `updatedAt`                                   | only the fields allowed for that list; otherwise `400`                |
| `order`       | `desc`                                        | `asc` \| `desc`                                                       |
| filters       | `type=image,video`                            | named parameters; multiple values separated by commas (= OR)          |
| range filters | `createdFrom=2026-11-01&createdTo=2026-11-30` | `YYYY-MM-DD` dates, inclusive, in the global time zone                |

Response:

```json
{ "items": [], "total": 132, "page": 1, "pageSize": 25 }
```

Sorting always uses `id` as a secondary criterion, so pagination is stable.

| List         | `q` searches in         | Filters                                                                                                                                                              | Sorting                                                       |
| ------------ | ----------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------- |
| Slides       | name, tag names         | `type`, `tags` + `tagMode=any\|all`, `untagged=true`, `importId`, `channelId` (slides in that channel), `unused=true` (in no channel), `createdBy`, `createdFrom/To` | `name`, `type`, `createdAt`, `updatedAt`, `defaultDurationMs` |
| Tags         | name                    | `unused=true`                                                                                                                                                        | `name`, `slideCount`, `createdAt`                             |
| Media        | original name           | `kind`, `inUse=true\|false`, `importId`, `createdFrom/To`                                                                                                            | `name`, `sizeBytes`, `durationMs`, `createdAt`                |
| Imports      | name                    | `kind`, `status`, `createdBy`                                                                                                                                        | `createdAt`, `name`, `status`                                 |
| Channels     | name, slug, description | `layout`, `screenId` (channels used by a screen)                                                                                                                     | `name`, `layout`, `itemCount`, `updatedAt`                    |
| Screens      | name, slug, location    | `status=online\|offline`, `channelId` (on air or default)                                                                                                            | `name`, `location`, `lastSeenAt`, `status`                    |
| Schedules    | name, channel name      | `screenId`, `channelId`, `state=active\|future\|expired`, `enabled`                                                                                                  | `name`, `priority`, `startDate`, `updatedAt`                  |
| Users        | name, email             | `role`, `active`                                                                                                                                                     | `name`, `email`, `role`, `lastLoginAt`                        |
| Activity log | details                 | `userId`, `action`, `entity`, `from/to`                                                                                                                              | `createdAt`                                                   |

**Exception**: channel items are not paginated, because they are reordered by dragging; see [07](07-channels.md#channel-items).

## Bulk actions

Bulk actions work on a **selection**, which can be:

```jsonc
{ "ids": [4, 8, 15] }                                  // items ticked by hand
{ "filter": { "q": "christmas", "tags": [3], "type": ["image"] } }  // "all 132 results"
{ "filter": { ... }, "excludeIds": [8] }               // all results except a few
```

The filter has the same fields as the corresponding list. The server resolves the selection, applies the action in **one transaction** and runs a single propagation of updates to the screens.

Response:

```json
{
  "affected": 130,
  "skipped": [{ "id": 21, "reason": "\"Home\" is used in a channel or in a composition" }]
}
```

Limit: 5000 items per request. Each bulk action produces a single activity log row with the action and the affected ids.

## Authentication and profile

| Method | Path                                  | Role              | Description                                                                                             |
| ------ | ------------------------------------- | ----------------- | ------------------------------------------------------------------------------------------------------- |
| GET    | `/api/setup`                          | public            | `{ needsSetup: boolean }`: true if no user exists yet                                                   |
| POST   | `/api/setup`                          | public, only once | creates the first admin (with `language`, also used as the screens' language); afterwards answers `409` |
| POST   | `/api/auth/login`                     | public            | `{ email, password, remember }` → sets the cookie                                                       |
| POST   | `/api/auth/logout`                    | V                 |                                                                                                         |
| GET    | `/api/auth/me`                        | V                 | current user                                                                                            |
| PATCH  | `/api/auth/me`                        | V                 | changes name, email and `language`                                                                      |
| POST   | `/api/auth/me/password`               | V                 | `{ currentPassword, newPassword }`                                                                      |
| GET    | `/api/auth/me/sessions`               | V                 | the user's active sessions                                                                              |
| DELETE | `/api/auth/me/sessions/:id`           | V                 | closes a session                                                                                        |
| POST   | `/api/auth/me/sessions/revoke-others` | V                 | closes all sessions except the current one                                                              |

## Users

| Method | Path                            | Role                                                                                       |
| ------ | ------------------------------- | ------------------------------------------------------------------------------------------ |
| GET    | `/api/users`                    | A                                                                                          |
| POST   | `/api/users`                    | A                                                                                          |
| GET    | `/api/users/:id`                | A                                                                                          |
| PATCH  | `/api/users/:id`                | A                                                                                          |
| POST   | `/api/users/:id/reset-password` | A — generates a temporary password and sets `must_change_password`                         |
| DELETE | `/api/users/:id`                | A — you cannot delete yourself nor the last admin                                          |
| POST   | `/api/users/bulk`               | A — actions `activate`, `deactivate` (skipping your own account and the last active admin) |

## Media

| Method | Path              | Role | Notes                                                                   |
| ------ | ----------------- | ---- | ----------------------------------------------------------------------- |
| GET    | `/api/media`      | V    | list                                                                    |
| POST   | `/api/media`      | E    | `multipart/form-data`, one or more files; creates media only, no slides |
| GET    | `/api/media/:id`  | V    | includes `usedBy`                                                       |
| PATCH  | `/api/media/:id`  | E    | rename                                                                  |
| DELETE | `/api/media/:id`  | E    | `409 IN_USE` if in use                                                  |
| POST   | `/api/media/bulk` | E    | actions: `delete` (media in use are skipped)                            |

Accepted types: `image/jpeg`, `image/png`, `image/webp`, `image/gif`, `image/svg+xml`, `video/mp4`, `video/webm`. The check is done on the file content, not just on the extension. PDFs are uploaded only through imports.

SVGs are not modified: `/media` and `/thumbs` are served with `Content-Security-Policy: default-src 'none'; …; sandbox` and `X-Content-Type-Options: nosniff`, so a script inside an SVG is not executed even when the file is opened directly (inside `<img>` browsers never execute scripts anyway).

### Static files

- `GET /media/:uid.:ext` — original file, with `Range` support (required for videos) and `Cache-Control: public, max-age=31536000, immutable`.
- `GET /thumbs/:uid.webp` — thumbnail.

Media URLs are public but unguessable (UUIDs): the player loads them without a session.

## Slides

| Method | Path                          | Role | Notes                                                                                                                                       |
| ------ | ----------------------------- | ---- | ------------------------------------------------------------------------------------------------------------------------------------------- |
| GET    | `/api/slides`                 | V    | list; each item includes `tags` and `channelCount`                                                                                          |
| POST   | `/api/slides`                 | E    |                                                                                                                                             |
| GET    | `/api/slides/:id`             | V    | includes `tags`, `usedBy` (channels, compositions) and `ancestors` (compositions that include it, even indirectly: they cannot be included) |
| PUT    | `/api/slides/:id`             | E    | replaces `config` (validated by type) and `tagIds`                                                                                          |
| POST   | `/api/slides/:id/duplicate`   | E    |                                                                                                                                             |
| POST   | `/api/slides/:id/thumbnail`   | E    | upload of a PNG/WebP generated by the client                                                                                                |
| DELETE | `/api/slides/:id`             | E    | `409 IN_USE` if used in channels or compositions; `?force=true` removes it from both (the layers that include it are deleted)               |
| GET    | `/api/slides/:id/render-data` | V    | `{ slide, media, slides }`: the slide, its media and the included slides (nested ones too), in the same format as the manifest              |
| POST   | `/api/slides/bulk`            | E    | see below                                                                                                                                   |

### Bulk actions on slides (`POST /api/slides/bulk`)

```jsonc
{
  "selection": { "filter": { "tags": [12] } },
  "action": { "type": "addToChannel", "channelId": 3, "position": "end", "durationMs": 8000 },
}
```

| `action.type`           | Parameters                                                                        | Effect                                                                                                     |
| ----------------------- | --------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------- |
| `addTags`               | `tagIds` and/or `newTags` (names, created if missing)                             | adds the tags                                                                                              |
| `removeTags`            | `tagIds`                                                                          | removes the tags                                                                                           |
| `setTags`               | `tagIds`, `newTags`                                                               | replaces all tags                                                                                          |
| `addToChannel`          | `channelId`, `position: start\|end`, `durationMs?`                                | adds the slides to the channel in the list's current order                                                 |
| `removeFromChannel`     | `channelId`                                                                       | removes the slides from that channel                                                                       |
| `removeFromAllChannels` | —                                                                                 | removes the slides from all channels                                                                       |
| `setDefaultDuration`    | `durationMs`                                                                      | sets the slides' default duration                                                                          |
| `setDisplay`            | `fit?`, `background?`, `position?`                                                | changes the fit (`image` and `video` slides only; the others are skipped)                                  |
| `duplicate`             | `suffix?` (default " (copy)"; the dashboard sends the one of the user's language) | duplicates the slides with their tags                                                                      |
| `delete`                | `force?`                                                                          | deletes; with `force` removes them from channels first; slides included in compositions are always skipped |

## Tags

| Method | Path                   | Role | Notes                                                                                 |
| ------ | ---------------------- | ---- | ------------------------------------------------------------------------------------- |
| GET    | `/api/tags`            | V    | list with `slideCount`                                                                |
| GET    | `/api/tags/suggest?q=` | V    | autocomplete (max 10)                                                                 |
| POST   | `/api/tags`            | E    | `{ name, color? }`                                                                    |
| PATCH  | `/api/tags/:id`        | E    | renames or changes color; if the new name already exists it answers `409` (use merge) |
| POST   | `/api/tags/:id/merge`  | E    | `{ intoTagId }`: moves all slides to the target tag and deletes this one              |
| DELETE | `/api/tags/:id`        | E    | removes the tag from the slides and deletes it                                        |
| POST   | `/api/tags/bulk`       | E    | actions: `delete`, `merge` (`intoTagId`)                                              |

## Imports

See [13](13-imports.md) for the complete flow.

| Method | Path                      | Role | Notes                                                                                                     |
| ------ | ------------------------- | ---- | --------------------------------------------------------------------------------------------------------- |
| GET    | `/api/imports`            | V    | list                                                                                                      |
| POST   | `/api/imports`            | E    | `{ kind: "pdf" \| "images", name?, options }` → creates the import in the `uploading` state               |
| POST   | `/api/imports/:id/files`  | E    | `multipart`, one or more files; can be called several times (the client uploads in parallel, 3 at a time) |
| POST   | `/api/imports/:id/start`  | E    | closes the upload and queues the import                                                                   |
| GET    | `/api/imports/:id`        | V    | status, counters, errors, created slides                                                                  |
| POST   | `/api/imports/:id/cancel` | E    | stops it; whatever was already created stays                                                              |
| DELETE | `/api/imports/:id`        | E    | `?deleteContent=true` also deletes the created slides and media (skipping those in use)                   |

Progress reaches the dashboard via WebSocket (`import:progress`).

## Channels

| Method | Path                                 | Role | Notes                                                                                                      |
| ------ | ------------------------------------ | ---- | ---------------------------------------------------------------------------------------------------------- |
| GET    | `/api/channels`                      | V    | list                                                                                                       |
| POST   | `/api/channels`                      | E    |                                                                                                            |
| GET    | `/api/channels/:id`                  | V    | includes all items, ordered, with their effective duration                                                 |
| PUT    | `/api/channels/:id`                  | E    | metadata and `layout_options`                                                                              |
| PUT    | `/api/channels/:id/items`            | E    | replaces the whole list `[{ id?, slideId, durationMs, isEnabled, validFrom, validTo }]` in the given order |
| POST   | `/api/channels/:id/duplicate`        | E    |                                                                                                            |
| DELETE | `/api/channels/:id`                  | E    |                                                                                                            |
| POST   | `/api/channels/bulk`                 | E    | actions: `delete`, `duplicate`, `setLayout`                                                                |
| GET    | `/api/channels/:id/preview-manifest` | V    | manifest of a single channel, for the preview                                                              |

Actions on items (duration for all or for the selected ones, enable/disable, remove) happen in the channel editor on the local copy; saving sends the complete list with `PUT /items`.

## Screens

| Method | Path                              | Role | Notes                                                                                |
| ------ | --------------------------------- | ---- | ------------------------------------------------------------------------------------ |
| GET    | `/api/screens`                    | V    | list; includes `status` (`online`/`offline`) and `currentChannel`                    |
| POST   | `/api/screens`                    | E    | generates `public_key`                                                               |
| GET    | `/api/screens/:id`                | V    |                                                                                      |
| PUT    | `/api/screens/:id`                | E    |                                                                                      |
| GET    | `/api/screens/:id/manifest`       | V    | the screen's manifest for the dashboard preview (does not mark the player as online) |
| POST   | `/api/screens/:id/regenerate-key` | A    | the old URL stops working; connected players receive `screen:revoked`                |
| POST   | `/api/screens/:id/commands`       | E    | `{ command: "reload" \| "identify" \| "next" \| "prev" }` forwarded via WebSocket    |
| DELETE | `/api/screens/:id`                | E    |                                                                                      |
| POST   | `/api/screens/bulk`               | E    | actions: `setDefaultChannel`, `command`, `delete`                                    |

## Scheduling

| Method | Path                                  | Role | Notes                                                                      |
| ------ | ------------------------------------- | ---- | -------------------------------------------------------------------------- |
| GET    | `/api/schedules`                      | V    | list (filterable by screen)                                                |
| GET    | `/api/schedules/:id`                  | V    |                                                                            |
| GET    | `/api/schedules/upcoming?hours=24`    | V    | upcoming channel switches of all screens (dashboard)                       |
| POST   | `/api/screens/:id/schedules`          | E    |                                                                            |
| PUT    | `/api/schedules/:id`                  | E    |                                                                            |
| DELETE | `/api/schedules/:id`                  | E    |                                                                            |
| POST   | `/api/schedules/bulk`                 | E    | actions: `enable`, `disable`, `delete`                                     |
| GET    | `/api/screens/:id/timeline?from=&to=` | V    | computed sequence `[{ from, to, channelId, scheduleId }]` for the calendar |

## Dashboard and settings

| Method | Path             | Role                                            |
| ------ | ---------------- | ----------------------------------------------- |
| GET    | `/api/stats`     | V — counts, online screens, space used by media |
| GET    | `/api/settings`  | V                                               |
| PUT    | `/api/settings`  | A — `siteName`, `timezone`, `screenLanguage`    |
| GET    | `/api/audit-log` | A — list                                        |

## Counters

Dashboard endpoints (`/api/counters…`), operator page endpoints (`/api/call/:token…`) and the `/api/ws/call` WebSocket: see [14](14-counters.md#api).

## Widget data

Widgets that use external data (weather, RSS, WordPress) never call external services directly: the server downloads the data, caches it and distributes it. This way 50 screens don't make 50 calls to the same API, and there are no CORS issues.

- **Player**: receives the data via WebSocket (`widget:data`), without making requests. See below.
- **Dashboard** (previews, editor): `GET /api/widgets/data/:source?<parameters>` (role V), same response and same cache.

| `source`    | Parameters                                         | Origin             | Default refresh |
| ----------- | -------------------------------------------------- | ------------------ | --------------- |
| `weather`   | `lat`, `lon`, `units`                              | Open-Meteo         | 15 min          |
| `feed`      | `url`, `maxItems`                                  | RSS/Atom           | 10 min          |
| `wordpress` | `site`, `count`, `categories?`, `tags?`, `search?` | WordPress REST API | 10 min          |

Other endpoints for the editor (role E):

| Method | Path                                      | Notes                                                                                                                                  |
| ------ | ----------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------- |
| GET    | `/api/widgets/geocode?q=`                 | Location search (Open-Meteo geocoding) → `[{ name, lat, lon }]`                                                                        |
| GET    | `/api/widgets/wordpress/categories?site=` | The site's categories → `[{ id, name, count }]`                                                                                        |
| GET    | `/api/widgets/check-frame?url=`           | Can the page be shown in a "web page" slide? → `{ reachable, status, embeddable, reason }` (X-Frame-Options and CSP `frame-ancestors`) |

**Source cache.** A source is identified by type + parameters (`dataSourceKey`, in `shared/`). The server fetches it on the first request (concurrent requests result in a single fetch) and caches it for its interval; it refetches only if some connected player uses it, and sends `widget:data` only if the data changed. On error it keeps the previous data and retries after 2 minutes. Sources no longer in use are evicted from the cache.

**Outbound requests.** Only `http(s)`; the IP resolved by DNS is checked on every connection and redirects (at most 5) are followed by hand, rechecking every destination: private, local and reserved addresses are blocked (anti-SSRF, also against DNS rebinding). 10 s timeout and 5 MB maximum response. For tests with services on the local network you can set `OUTBOUND_ALLOW_PRIVATE=true` (see [01](01-architecture.md)).

## Player REST API

Authenticated by the screen's `public_key`, without a session.

| Method | Path                        | Notes                                                                                                                                                               |
| ------ | --------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| GET    | `/api/player/:key/manifest` | complete manifest (see [06](06-screens-player.md)); supports `ETag`/`If-None-Match`. It is called **only** at startup and when the WebSocket signals a new version. |

Unknown or revoked key → `404`; the player shows the "Screen not configured" page.

## Player WebSocket — `/api/ws/player?key=<public_key>`

### Connection and presence

- The server sends a WebSocket protocol **ping** every 30 s; the browser answers automatically with a pong. No application-level heartbeat.
- A screen is online as long as the connection is open and answers pings; after 2 unanswered pings the server closes the connection and marks it offline.
- `last_seen_at` is updated on pongs, writing to the database at most once a minute.

### Player → server messages

| `type`   | Payload                                                                             | When                                                      |
| -------- | ----------------------------------------------------------------------------------- | --------------------------------------------------------- |
| `hello`  | `{ playerVersion, userAgent, viewport: { w, h }, manifestVersion \| null, sentAt }` | right after connecting                                    |
| `status` | `{ channelId, slideId }`                                                            | on every channel or slide change (at most one per second) |
| `error`  | `{ message, slideId? }`                                                             | playback errors                                           |

### Server → player messages

| `type`             | Payload                           | Player action                                                                                                                                     |
| ------------------ | --------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| `welcome`          | `{ serverTime, manifestVersion }` | computes the offset between its own clock and the server's; if `manifestVersion` differs from the version it has, downloads the manifest via REST |
| `manifest:updated` | `{ version }`                     | downloads the manifest via REST                                                                                                                   |
| `widget:data`      | `{ key, data, fetchedAt }`        | updates the widgets that use that source                                                                                                          |
| `command`          | `{ command }`                     | `reload`, `identify`, `next`, `prev`                                                                                                              |
| `time:sync`        | `{ serverTime }`                  | recomputes the offset (every 6 hours)                                                                                                             |
| `screen:revoked`   | —                                 | goes back to the "not configured" page                                                                                                            |

### Widget data

- The manifest lists the data sources used by the screen's widgets (`dataSources`, with a key computed deterministically from type + parameters, function in `shared/`).
- After `welcome` and on every new manifest the server immediately sends the cached data for those sources, then a new `widget:data` only when the data changes.
- The server refreshes a source only while at least one connected screen uses it. If the refresh fails it keeps the previous data.

### Reconnection

Exponential backoff with jitter (1 s → max 60 s). On reconnection `hello`/`welcome` compare the manifest version, so updates missed during the disconnection are recovered without polling.

## Dashboard WebSocket — `/api/ws/admin`

Authenticated by the cookie.

| `type`            | Payload                                                         | Use                                                                                                  |
| ----------------- | --------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------- |
| `screen:status`   | `{ screenId, online, lastSeenAt, channelId, slideId }`          | realtime screen status                                                                               |
| `import:progress` | `{ importId, status, processedItems, totalItems, failedItems }` | import progress bars                                                                                 |
| `data:changed`    | `{ entity, ids }`                                               | the client invalidates the affected queries (TanStack Query), so lists opened by other users refresh |
| `notification`    | `{ level, message: { key, params }, link? }`                    | topbar bell (e.g. screen offline, import completed)                                                  |

## Update propagation

On every write to slides, tags, channels, channel items, screens or schedules (bulk actions and imports included) the server:

1. computes the affected screens (slide → walking up `slide_refs` → `channel_slides` → channels → `schedules`/`default_channel_id` → screens);
2. recomputes the manifest version of those screens (content hash);
3. sends `manifest:updated` to the connected players, grouping close-together changes (1 s debounce);
4. sends `data:changed` to the dashboard.

A change of the global time zone (`settings.timezone`) affects **all** screens.
