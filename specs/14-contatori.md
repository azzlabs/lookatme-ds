# 14 — Contatori "chiama numero"

Un **contatore** è un numero che gli operatori fanno avanzare da una pagina dedicata (anche dal
telefono): il classico "eliminacode" di uno sportello o di un banco. Gli schermi lo mostrano con
il widget **Chiama numero**, in tempo reale.

- Il contatore è un'entità a sé (Gestione → **Contatori**): più widget, anche su schermi diversi,
  possono usare lo stesso contatore e mostrano lo stesso valore e lo stesso storico. Esempio: il
  numero grande sullo schermo della sala d'attesa e l'elenco delle ultime chiamate su un altro.
- Ogni contatore ha una **pagina degli operatori** raggiungibile con un indirizzo segreto
  (`/call/<token>`), come gli schermi. Il token dà accesso **in scrittura** solo a quel contatore:
  chi lo conosce può chiamare il prossimo numero o tornare indietro, nient'altro.

## Dati

### `counters`

| Campo                  | Tipo                        | Note                                                    |
| ---------------------- | --------------------------- | ------------------------------------------------------- |
| id                     | INTEGER PK                  |                                                         |
| name                   | TEXT                        | es. "Anagrafe"                                          |
| search_text            | TEXT                        | nome normalizzato (ricerca)                             |
| public_token           | TEXT UNIQUE                 | 24 byte casuali in base64url; si può rigenerare         |
| value                  | INTEGER                     | numero attuale (0 = nessuno ancora chiamato)            |
| keep_history           | BOOLEAN                     | registra chi ha chiamato quale numero                   |
| wrap_at                | INTEGER NULL                | dopo questo numero si riparte da 1 (es. 99); null = mai |
| created_by             | INTEGER FK → users SET NULL |                                                         |
| created_at, updated_at | INTEGER (ms)                |                                                         |

### `counter_calls`

| Campo      | Tipo                                    | Note                         |
| ---------- | --------------------------------------- | ---------------------------- |
| id         | INTEGER PK                              |                              |
| counter_id | INTEGER FK → counters ON DELETE CASCADE |                              |
| number     | INTEGER                                 | numero chiamato              |
| label      | TEXT                                    | targhetta di chi ha chiamato |
| created_at | INTEGER (ms)                            |                              |

Si conservano le ultime 500 chiamate per contatore.

## Regole

- **Prossimo numero**: `value + 1`, oppure 1 se `wrap_at` è impostato e il valore l'ha raggiunto.
  L'operazione è atomica (transazione): due operatori che premono insieme ottengono numeri diversi.
  Con lo storico attivo si registra la chiamata con la targhetta dell'operatore.
- **Numero precedente** (correzione di una chiamata sbagliata): `value - 1`, mai sotto zero. Se
  l'ultima chiamata registrata è proprio quella del numero attuale, viene tolta dallo storico.
- **Azzera / imposta** (dalla dashboard): imposta il valore (di solito 0) ed eventualmente svuota
  lo storico.
- **Nuovo link**: rigenera il token; le pagine degli operatori aperte con quello vecchio vengono
  disconnesse e mostrano "Link non valido".
- Limite di 5 azioni al secondo per contatore dalla pagina degli operatori (doppi tocchi, abusi).
- Un contatore eliminato: i widget mostrano "Contatore non disponibile".

## Pagina dell'operatore — `/call/<token>`

Pagina a sé (entrata `call.html`, come il player), pensata per il telefono:

1. alla prima apertura chiede la **targhetta** (es. "Sportello 2", massimo 40 caratteri), salvata
   sul dispositivo (`localStorage`); si può cambiare in qualsiasi momento;
2. poi mostra solo il numero attuale, il **tasto grande "Chiama il prossimo"** (con il numero
   che verrà chiamato) e, sotto, il **tastino "Torna al numero precedente"**.

Il valore si aggiorna in tempo reale anche per le chiamate degli altri operatori, tramite il
WebSocket `/api/ws/call?token=<token>` (nessun polling). Indicatore "collegato/riconnessione".
Vibrazione breve alla chiamata, dove supportata.

## Widget "Chiama numero" (`counter`)

| Prop           | Tipo                            | Default          | Note                                            |
| -------------- | ------------------------------- | ---------------- | ----------------------------------------------- |
| `counterId`    | id                              | —                | scelta tra i contatori                          |
| `view`         | `number` \| `history` \| `both` | `number`         | numero chiamato, storico, o entrambi            |
| `title`        | string                          | "Numero servito" | intestazione; vuota = nessuna                   |
| `showLabel`    | boolean                         | `true`           | targhetta di chi ha chiamato                    |
| `digits`       | 0–6                             | `0`              | cifre minime (3 → "007")                        |
| `historyCount` | 1–20                            | `5`              | chiamate nello storico                          |
| `showTime`     | boolean                         | `true`           | ora delle chiamate nello storico                |
| `highlight`    | boolean                         | `true`           | animazione quando cambia il numero              |
| `chime`        | boolean                         | `false`          | "din-don" sintetizzato quando il numero aumenta |

Più le proprietà di stile comuni. La targhetta accanto al numero si mostra solo se l'ultima
chiamata è proprio il numero mostrato (dopo un azzeramento non compare una targhetta vecchia).
Con `both` il numero sta a sinistra e lo storico a destra (in verticale: sopra e sotto).

**Dati**: sorgente `counter` (parametro `id`), `{ id, name, value, updatedAt, calls }` con le
ultime 20 chiamate. È una sorgente **interna**: il server la legge dal database e, a ogni
modifica del contatore, la rilegge subito (`sources.push`) e la invia ai player abbonati con
`widget:data`. La dashboard riceve `data:changed` con entità `counters` e aggiorna anteprime,
liste e dettaglio.

## API

Dashboard (sessione):

| Metodo | Path                                 | Ruolo | Note                                                        |
| ------ | ------------------------------------ | ----- | ----------------------------------------------------------- |
| GET    | `/api/counters`                      | V     | lista (ricerca `q`, ordinamento `name`/`value`/`updatedAt`) |
| POST   | `/api/counters`                      | E     | `{ name, keepHistory, wrapAt }`                             |
| GET    | `/api/counters/:id`                  | V     | include `publicToken`, `lastCall`, `callCount`              |
| PUT    | `/api/counters/:id`                  | E     |                                                             |
| DELETE | `/api/counters/:id`                  | E     | elimina anche lo storico                                    |
| POST   | `/api/counters/:id/reset`            | E     | `{ value = 0, clearHistory = false }`                       |
| POST   | `/api/counters/:id/regenerate-token` | E     |                                                             |
| GET    | `/api/counters/:id/calls`            | V     | storico paginato (ricerca per targhetta, ordinamento)       |
| DELETE | `/api/counters/:id/calls`            | E     | svuota lo storico                                           |

Pagina degli operatori (token nell'URL, nessuna sessione):

| Metodo | Path                         | Note                                                                                     |
| ------ | ---------------------------- | ---------------------------------------------------------------------------------------- |
| GET    | `/api/call/:token`           | `{ name, value, next, lastCall, updatedAt }`                                             |
| POST   | `/api/call/:token/next`      | `{ label }` → nuovo stato                                                                |
| POST   | `/api/call/:token/prev`      | `{ label }` → nuovo stato                                                                |
| WS     | `/api/ws/call?token=<token>` | messaggi `{ type: "state", state }`; chiusura 4404 (link non valido) o 4403 (rigenerato) |

## Fase 2

- Azzeramento automatico ogni giorno a un orario.
- Annuncio vocale del numero sugli schermi (sintesi vocale del browser).
- Più contatori nello stesso widget (es. un riquadro per servizio).
- Link distinti per operatore (revocabili singolarmente).
