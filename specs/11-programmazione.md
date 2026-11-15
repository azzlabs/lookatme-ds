# 11 — Programmazione (schedule)

Ogni schermo ha un **canale predefinito** e zero o più **regole di programmazione** che, in determinate fasce orarie o date, mettono in onda un altro canale.

## Regola

| Campo                  | Significato                                                                                      |
| ---------------------- | ------------------------------------------------------------------------------------------------ |
| `channelId`            | canale da mostrare                                                                               |
| `daysOfWeek`           | giorni della settimana in cui vale (bitmask: lun=1, mar=2, mer=4, gio=8, ven=16, sab=32, dom=64) |
| `startTime`, `endTime` | fascia oraria `HH:MM` (inizio incluso, fine esclusa); vuoti = tutto il giorno                    |
| `startDate`, `endDate` | periodo di validità (estremi inclusi); vuoti = sempre                                            |
| `priority`             | intero; in caso di sovrapposizione vince il valore più alto                                      |
| `isEnabled`            | regola attiva o sospesa                                                                          |

Orari e date si interpretano nel **fuso orario globale** dell'installazione (`settings.timezone`), uguale per tutti gli schermi e indipendente dall'orologio del dispositivo. Come istante corrente il player usa l'ora del server (ora del dispositivo corretta con lo scarto calcolato via WebSocket, vedi [06](06-schermi-player.md#orologio)), quindi anche un dispositivo con l'orologio sbagliato cambia canale all'orario giusto.

Esempi:

- "Menu colazione" lun–ven 07:00–11:00, priorità 10.
- "Promo Black Friday" dal 28/11 al 01/12, tutto il giorno, priorità 50 (copre anche il menu).
- "Notte" tutti i giorni 22:00–06:00 (attraversa la mezzanotte), priorità 5.

## Algoritmo di risoluzione

Funzione pura in `shared/schedule.ts`, usata **identica** da player, server e dashboard:

```
resolveChannel(now, timezone, schedules, defaultChannelId) → { channelId, scheduleId | null, until }
```

1. Converte `now` nell'ora locale del fuso orario globale.
2. Considera le regole attive (`isEnabled`) che corrispondono a `now`:
   - la data locale è dentro `[startDate, endDate]`;
   - il giorno è in `daysOfWeek`;
   - l'ora è in `[startTime, endTime)`.
   - Fascia che attraversa la mezzanotte (`endTime ≤ startTime`): la parte dopo la mezzanotte appartiene al giorno di **inizio**; quindi per l'ora 02:00 di sabato si controlla se venerdì è nei giorni e nel periodo di validità.
3. Fra le regole corrispondenti sceglie quella con `priority` più alta; a parità, quella aggiornata più di recente (`updated_at`), poi quella con `id` più alto.
4. Se nessuna regola corrisponde → `defaultChannelId`; se è nullo → nessun canale (schermata "Nessun contenuto programmato").
5. `until` è il prossimo istante in cui il risultato potrebbe cambiare (il più vicino tra inizi e fini delle regole), usato dal player per programmare il prossimo controllo e dalla dashboard per "in onda fino alle…".

Il player rivaluta la funzione a ogni `until`, comunque almeno ogni 60 s, e a ogni nuovo manifest. Se il canale cambia, la slide corrente viene interrotta e parte il nuovo canale con la sua transizione di ingresso.

Passaggi all'ora legale/solare: i fusi IANA si gestiscono con `Intl` (nessuna libreria). Un orario che non esiste (es. 02:30 nel giorno del passaggio all'ora legale) viene spostato avanti della durata del salto, cioè alle 03:30 (come `Temporal` con disambiguazione "compatible"); nel giorno del ritorno all'ora solare una fascia che comprende le 02:00–03:00 dura un'ora in più.

Oltre alle regole il manifest contiene i canali che possono andare in onda (predefinito e programmati) e il player ne scarica in anticipo i media, così il cambio di canale funziona anche senza rete. Se nessuna slide del canale si carica, il player mostra la schermata con l'orologio finché una non riesce.

## Timeline

`GET /api/screens/:id/timeline?from=YYYY-MM-DD&to=YYYY-MM-DD` (massimo 62 giorni) restituisce gli intervalli calcolati applicando l'algoritmo su tutto il periodo, per disegnare il calendario in dashboard. `GET /api/schedules/upcoming?hours=24` restituisce i prossimi cambi di canale di tutti gli schermi per la card "Prossimi cambi di programmazione".

## Interfaccia

- **Vista calendario** settimanale per schermo: righe ore 00–24, colonne giorni; blocchi colorati per canale (colore derivato dall'id del canale); sotto i blocchi delle regole, una fascia sottile mostra il risultato effettivo (quale canale va davvero in onda).
- Click su uno spazio vuoto o trascinamento su più ore → crea una regola precompilata.
- Click su un blocco → modifica in un pannello laterale.
- **Vista elenco** delle regole con filtri (attive, scadute, future).
- Avviso quando una regola è sempre coperta da un'altra con priorità più alta (non andrebbe mai in onda).

## ⏭ Fase 2

- Regole su **gruppi di schermi**.
- **Override immediato** ("Manda in onda ora per 30 minuti" dalla pagina dello schermo): regola temporanea con priorità massima.
- Programmazione a livello di elemento del canale per fasce orarie (oggi c'è solo la finestra di validità con date).
