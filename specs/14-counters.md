# 14 — "Call number" counters

A **counter** is a number that operators advance from a dedicated page (from a phone too): the
classic queue ticket system of a service desk or a counter. Screens show it with the **Call
number** widget, in real time.

- The counter is an entity of its own (Management → **Counters**): several widgets, even on
  different screens, can use the same counter and show the same value and the same history.
  Example: the big number on the waiting room screen and the list of the latest calls on another.
- Each counter has an **operator page** reachable through a secret address (`/call/<token>`),
  like screens. The token grants **write** access to that counter only: whoever knows it can call
  the next number or go back, nothing else.

## Data

### `counters`

| Field                  | Type                        | Notes                                                            |
| ---------------------- | --------------------------- | ---------------------------------------------------------------- |
| id                     | INTEGER PK                  |                                                                  |
| name                   | TEXT                        | e.g. "Registry office"                                           |
| search_text            | TEXT                        | normalized name (search)                                         |
| public_token           | TEXT UNIQUE                 | 24 random bytes in base64url; can be regenerated                 |
| value                  | INTEGER                     | current number (0 = none called yet)                             |
| keep_history           | BOOLEAN                     | records who called which number                                  |
| wrap_at                | INTEGER NULL                | after this number it starts again from 1 (e.g. 99); null = never |
| created_by             | INTEGER FK → users SET NULL |                                                                  |
| created_at, updated_at | INTEGER (ms)                |                                                                  |

### `counter_calls`

| Field      | Type                                    | Notes                   |
| ---------- | --------------------------------------- | ----------------------- |
| id         | INTEGER PK                              |                         |
| counter_id | INTEGER FK → counters ON DELETE CASCADE |                         |
| number     | INTEGER                                 | number called           |
| label      | TEXT                                    | label of whoever called |
| created_at | INTEGER (ms)                            |                         |

The last 500 calls per counter are kept.

## Rules

- **Next number**: `value + 1`, or 1 if `wrap_at` is set and the value has reached it. The
  operation is atomic (transaction): two operators pressing at the same time get different
  numbers. With history enabled the call is recorded with the operator's label.
- **Previous number** (correcting a wrong call): `value - 1`, never below zero. If the last
  recorded call is exactly the one for the current number, it is removed from the history.
- **Reset / set** (from the dashboard): sets the value (usually 0) and optionally clears the
  history.
- **New link**: regenerates the token; operator pages opened with the old one are disconnected
  and show "Invalid link".
- Limit of 5 actions per second per counter from the operator page (double taps, abuse).
- A deleted counter: widgets show "Counter not available".

## Operator page — `/call/<token>`

A standalone page (`call.html` entry, like the player), designed for phones:

The page uses the screens' language (global setting).

1. on first open it asks for the **label** (e.g. "Desk 2", at most 40 characters), saved on the
   device (`localStorage`); it can be changed at any time;
2. then it shows only the current number, the **big "Call next" button** (with the number that
   will be called) and, below, the **small "Back to the previous number" button**.

The value updates in real time also for other operators' calls, through the
`/api/ws/call?token=<token>` WebSocket (no polling). "Connected/reconnecting" indicator. Short
vibration on call, where supported.

## "Call number" widget (`counter`)

| Prop           | Type                            | Default                          | Notes                                           |
| -------------- | ------------------------------- | -------------------------------- | ----------------------------------------------- |
| `counterId`    | id                              | —                                | choice among the counters                       |
| `view`         | `number` \| `history` \| `both` | `number`                         | called number, history, or both                 |
| `title`        | string                          | "Numero servito" ("Now serving") | heading; empty = none                           |
| `showLabel`    | boolean                         | `true`                           | label of whoever called                         |
| `digits`       | 0–6                             | `0`                              | minimum digits (3 → "007")                      |
| `historyCount` | 1–20                            | `5`                              | calls in the history                            |
| `showTime`     | boolean                         | `true`                           | time of the calls in the history                |
| `highlight`    | boolean                         | `true`                           | animation when the number changes               |
| `chime`        | boolean                         | `false`                          | synthesized "ding-dong" when the number goes up |

Plus the common style properties. The label next to the number is shown only if the last call is
exactly the number shown (after a reset an old label doesn't appear). With `both` the number is
on the left and the history on the right (vertically: top and bottom).

**Data**: `counter` source (parameter `id`), `{ id, name, value, updatedAt, calls }` with the
last 20 calls. It is an **internal** source: the server reads it from the database and, on every
change to the counter, rereads it immediately (`sources.push`) and sends it to subscribed players
with `widget:data`. The dashboard receives `data:changed` with entity `counters` and refreshes
previews, lists and detail.

## API

Dashboard (session):

| Method | Path                                 | Role | Notes                                                 |
| ------ | ------------------------------------ | ---- | ----------------------------------------------------- |
| GET    | `/api/counters`                      | V    | list (search `q`, sorting `name`/`value`/`updatedAt`) |
| POST   | `/api/counters`                      | E    | `{ name, keepHistory, wrapAt }`                       |
| GET    | `/api/counters/:id`                  | V    | includes `publicToken`, `lastCall`, `callCount`       |
| PUT    | `/api/counters/:id`                  | E    |                                                       |
| DELETE | `/api/counters/:id`                  | E    | also deletes the history                              |
| POST   | `/api/counters/:id/reset`            | E    | `{ value = 0, clearHistory = false }`                 |
| POST   | `/api/counters/:id/regenerate-token` | E    |                                                       |
| GET    | `/api/counters/:id/calls`            | V    | paginated history (search by label, sorting)          |
| DELETE | `/api/counters/:id/calls`            | E    | clears the history                                    |

Operator page (token in the URL, no session):

| Method | Path                         | Notes                                                                                     |
| ------ | ---------------------------- | ----------------------------------------------------------------------------------------- |
| GET    | `/api/call/:token`           | `{ name, value, next, lastCall, updatedAt }`                                              |
| POST   | `/api/call/:token/next`      | `{ label }` → new state                                                                   |
| POST   | `/api/call/:token/prev`      | `{ label }` → new state                                                                   |
| WS     | `/api/ws/call?token=<token>` | `{ type: "state", state }` messages; close code 4404 (invalid link) or 4403 (regenerated) |

## Phase 2

- Automatic daily reset at a given time.
- Voice announcement of the number on screens (browser speech synthesis).
- Several counters in the same widget (e.g. one box per service).
- Separate links per operator (individually revocable).
