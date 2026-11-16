# LookAtMe-DS — Specifiche

Questa cartella contiene le specifiche funzionali e tecniche di **LookAtMe-DS**, un'applicazione di digital signage composta da:

- **server**: Node.js + SQLite, espone API REST, WebSocket e serve i media;
- **client**: React + Tailwind, contiene la dashboard di amministrazione (stile SB Admin 2) e il **player** pubblico che gira a schermo intero sui dispositivi.

## Indice

| #   | Documento                                              | Contenuto                                                                   |
| --- | ------------------------------------------------------ | --------------------------------------------------------------------------- |
| 01  | [Architettura](01-architettura.md)                     | Stack, struttura del monorepo, flussi principali, deploy                    |
| 02  | [Modello dati](02-modello-dati.md)                     | Schema SQLite, relazioni, convenzioni                                       |
| 03  | [API server](03-api-server.md)                         | Endpoint REST, WebSocket, upload, proxy per i widget                        |
| 04  | [Utenti e autenticazione](04-utenti-autenticazione.md) | Ruoli, permessi, sessioni, primo avvio                                      |
| 05  | [Dashboard UI](05-dashboard-ui.md)                     | Design system SB Admin 2 in Tailwind, layout, pagine                        |
| 06  | [Schermi e player](06-schermi-player.md)               | Schermi, pagina pubblica fullscreen, manifest, realtime, offline            |
| 07  | [Canali](07-canali.md)                                 | Collezioni di slide e modalità di visualizzazione (slideshow, scroll, grid) |
| 08  | [Slide](08-slide.md)                                   | Tipi di slide: immagine, video, widget, frame, composizione                 |
| 09  | [Editor di composizione](09-editor-composizione.md)    | Editor visuale per comporre slide a livelli                                 |
| 10  | [Widget](10-widget.md)                                 | Sistema di widget e primi widget da realizzare                              |
| 11  | [Programmazione (schedule)](11-programmazione.md)      | Cambio automatico del canale sugli schermi                                  |
| 12  | [Roadmap](12-roadmap.md)                               | Milestone di sviluppo                                                       |
| 13  | [Importazioni](13-importazioni.md)                     | PDF → slide immagine, caricamento di immagini in blocco, tag automatici     |
| 14  | [Contatori](14-contatori.md)                           | "Chiama numero": pagina degli operatori, widget, storico condiviso          |

## Glossario

| Termine                       | Significato                                                                                                                    |
| ----------------------------- | ------------------------------------------------------------------------------------------------------------------------------ |
| **Schermo** (screen)          | Un dispositivo fisico (TV, monitor, totem) che apre la pagina pubblica del player.                                             |
| **Canale** (channel)          | Una collezione ordinata di slide più i metadati che indicano _come_ mostrarle (slideshow, scroll, grid).                       |
| **Slide**                     | L'unità di contenuto: immagine, video, widget, frame (iframe) o composizione di più elementi.                                  |
| **Composizione**              | Una slide formata da più **livelli** posizionati su una tela (es. sfondo + iframe trasparente + widget orologio).              |
| **Livello** (layer)           | Un elemento posizionato all'interno di una composizione.                                                                       |
| **Programmazione** (schedule) | Una regola che, in una certa finestra temporale, assegna un canale a uno schermo.                                              |
| **Media**                     | Un file caricato (immagine o video) nella libreria.                                                                            |
| **Tag**                       | Etichetta libera assegnata alle slide, per filtrarle e selezionarle in gruppo.                                                 |
| **Importazione**              | Creazione automatica di molte slide da un PDF (una per pagina) o da un gruppo di immagini, con un tag comune.                  |
| **Azione bulk**               | Un'operazione applicata in un colpo solo a più elementi selezionati (es. aggiungere un tag, inserire in un canale, eliminare). |
| **Manifest**                  | Il documento JSON che il player scarica: contiene tutto ciò che serve per riprodurre i contenuti di uno schermo.               |
| **Player**                    | L'applicazione che gira a schermo intero sul dispositivo e riproduce il manifest.                                              |

## Convenzioni

- Specifiche in italiano; codice, identificatori, nomi di tabelle e campi in inglese.
- Le decisioni ancora aperte sono marcate con **❓ Da decidere**.
- Le funzionalità rimandate a fasi successive sono marcate con **⏭ Fase 2**.

## Decisioni prese

| #   | Tema                  | Decisione                                                                                                                                      |
| --- | --------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | Linguaggio            | **TypeScript** su server, client e `shared/`.                                                                                                  |
| 2   | Codice condiviso      | Workspace **`shared/`** per schemi zod, tipi e logica pura (es. algoritmo di programmazione). È una libreria, non un terzo modulo applicativo. |
| 3   | Icone                 | **Lucide** (`lucide-react`).                                                                                                                   |
| 4   | Accesso degli schermi | **URL con chiave segreta** (`/play/<public_key>`), rigenerabile da un admin. Nessun pairing con codice.                                        |
| 5   | Fuso orario           | **Unico e globale**, nelle impostazioni (`settings.timezone`); vale per tutti gli schermi.                                                     |
| 6   | Lingua                | **Solo italiano**, per dashboard, player e messaggi di errore dell'API. Niente libreria i18n. Date e numeri formattati con locale `it-IT`.     |

## Decisioni aperte

Nessuna al momento.
