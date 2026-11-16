# 10 — Widget

Un widget è un componente React che disegna contenuto dinamico (orologio, meteo, notizie, ...) all'interno di una slide o di un livello di composizione.

## Registro dei widget

La definizione di un widget è divisa tra `shared/` (ciò che serve anche al server) e il client (ciò che disegna):

```ts
// shared/src/widgets.ts — validato dal server, usato per generare il form
WIDGET_SCHEMAS: Record<WidgetId, ZodObject>; // props con default e metadati `.meta()`
WIDGET_LABELS: Record<WidgetId, { name: string; description: string }>;
widgetConfigSchema; // { widget: WidgetId, props } — unione discriminata su `widget`
widgetDataSource(config): DataSourceRef | null; // { source: "weather" | "feed" | "wordpress", params }

// client/src/render/widgets/registry.ts
interface WidgetDefinition<W extends WidgetId> {
  icon: LucideIcon;
  Component: React.ComponentType<{ props: WidgetProps<W>; active: boolean }>;
  expand?: (props: WidgetProps<W>, data: unknown) => WidgetProps<W>[] | null; // più slide nello slideshow
}
```

Il resto arriva al widget dal contesto, non dalle props:

- `useRenderEnv()` → `{ now, timezone }`: ora (sul player quella del server) e fuso globale;
- `useWidgetData(ref)` → ultimi dati della sorgente (`{ data, fetchedAt, error }`), `undefined` finché non arrivano;
- `useBoxSize()` → dimensioni del riquadro in px della tela di riferimento (le scale CSS non contano);
- `useTicker(ms, active)` → ora aggiornata a intervalli allineati (orologi, conti alla rovescia).

Regole:

- I widget si adattano al riquadro: la dimensione del testo si calcola da larghezza e altezza (`fitFont`), moltiplicata per la prop `scale`. Nei riquadri verticali l'articolo WordPress con immagine laterale la sposta in alto.
- `active = false`: la slide non è visibile, il widget sospende timer e animazioni (es. il ticker si ferma).
- Un widget è "pronto" appena montato (i dati possono arrivare dopo): mostra un messaggio discreto ("Caricamento…", "Meteo non disponibile") finché non ci sono.
- Nessun widget fa chiamate dirette a servizi esterni né richieste periodiche: i dati li scarica il server (vedi [03](03-api-server.md#dati-dei-widget)).
  - Sul **player** i dati arrivano via WebSocket (`widget:data`) e restano in memoria anche senza rete; un errore non cancella i dati precedenti.
  - In **dashboard** (anteprime, editor) li scarica `RestWidgetDataProvider` da `/api/widgets/data/:source`, al massimo una volta ogni 5 minuti per sorgente.
- **Espansione**: se un widget definisce `expand`, il renderer dello slideshow sostituisce l'elemento con una slide per ogni risultato (es. un articolo per slide), con la durata dell'elemento originale. Gli elementi espansi hanno id virtuali negativi (`-(id*1000 + i + 1)`); verso l'esterno (stato dello schermo, errori) si riportano gli id reali. Quando arrivano nuovi dati la sequenza si ricalcola. Vedi [07](07-canali.md#slide-che-si-espandono).

### Form delle proprietà

Il form della dashboard è generato da `z.toJSONSchema(WIDGET_SCHEMAS[id], { io: "input" })`, che conserva i metadati:

| Metadato             | Effetto                                                                                 |
| -------------------- | --------------------------------------------------------------------------------------- |
| `title`              | etichetta del campo                                                                     |
| `description`        | suggerimento sotto il campo                                                             |
| `options`            | etichette dei valori di un'enum (select) o di un array di enum (checkbox)               |
| `group: "Stile"`     | il campo va nella sezione richiudibile "Stile"                                          |
| `showIf`             | il campo si vede solo se un altro campo ha uno dei valori indicati                      |
| `ui: "color"`        | selettore colore; `colorOrTransparent` aggiunge "Trasparente"                           |
| `ui: "textarea"`     | testo su più righe                                                                      |
| `ui: "timezone"`     | elenco dei fusi, vuoto = fuso globale                                                   |
| `ui: "datetime"`     | data e ora nel fuso globale, salvata come istante ISO                                   |
| `ui: "location"`     | ricerca della località (`/api/widgets/geocode`), salva nome e coordinate                |
| `ui: "wpCategories"` | categorie del sito WordPress indicato (`/api/widgets/wordpress/categories`), a checkbox |
| `ui: "url"`          | campo indirizzo                                                                         |
| `ui: "scale"`        | cursore in percentuale                                                                  |
| `ui: "hidden"`       | non mostrato (es. `postIndex`, usato dall'espansione)                                   |

Gli altri tipi diventano: booleano → interruttore, numero → campo numerico con min/max, stringa → campo di testo. Gli errori del server (`config.props.<campo>`) appaiono sul campo.

## Proprietà di stile comuni

Tutti i widget accettano, oltre alle proprie:

| Prop         | Default                                                    |
| ------------ | ---------------------------------------------------------- |
| `fontFamily` | `Nunito`                                                   |
| `color`      | `#ffffff`                                                  |
| `background` | `transparent`                                              |
| `align`      | `center`                                                   |
| `scale`      | `1` (moltiplicatore della dimensione automatica del testo) |

## Primi widget

### Orologio (`clock`)

| Prop         | Tipo                              | Default                                                                         |
| ------------ | --------------------------------- | ------------------------------------------------------------------------------- |
| `style`      | `digital` \| `analog`             | `digital`                                                                       |
| `format`     | `HH:mm` \| `HH:mm:ss` \| `h:mm a` | `HH:mm`                                                                         |
| `showDate`   | boolean                           | `true`                                                                          |
| `dateFormat` | string                            | `EEEE d MMMM` (es. "sabato 15 novembre")                                        |
| `timezone`   | string \| null                    | null = fuso orario globale; un valore diverso serve per gli orologi "dal mondo" |

### Data (`date`)

Solo la data, con formato configurabile; utile in composizioni.

### Testo (`text`)

Testo semplice su più righe (grassetto, posizione verticale) con opzione **ticker**: scorrimento orizzontale continuo a velocità configurabile (px/s). La dimensione si adatta al riquadro in modo che tutto il testo sia visibile. Per il testo formattato (grassetto, corsivo, link, elenchi) si usa un livello **testo** in una composizione (vedi [09](09-editor-composizione.md)). ⏭ Fase 2: stesso editor anche per il widget.

### Meteo (`weather`)

Dati da **Open-Meteo** (gratuito, senza chiave API) tramite la sorgente `weather` del server.

| Prop       | Tipo                                                 | Default                    |
| ---------- | ---------------------------------------------------- | -------------------------- |
| `location` | `{ name, lat, lon }`                                 | dalle impostazioni globali |
| `units`    | `metric` \| `imperial`                               | `metric`                   |
| `view`     | `current` \| `today` \| `forecast-3` \| `forecast-5` | `current`                  |
| `showIcon` | boolean                                              | `true`                     |

La scelta della località nel form usa la geocodifica di Open-Meteo (tramite il server).

### Notizie / RSS (`feed`)

Dati dalla sorgente `feed` del server.

| Prop        | Tipo                           | Default                    |
| ----------- | ------------------------------ | -------------------------- |
| `url`       | string                         | —                          |
| `mode`      | `list` \| `ticker` \| `rotate` | `list`                     |
| `maxItems`  | number                         | `5`                        |
| `showImage` | boolean                        | `true`                     |
| `showDate`  | boolean                        | `false`                    |
| `rotateMs`  | number                         | `8000` (modalità `rotate`) |

### WordPress (`wordpress`)

Mostra gli ultimi N articoli di un sito WordPress usando la sua REST API pubblica (`/wp-json/wp/v2/posts?_embed`), tramite la sorgente `wordpress` del server.

**Dati normalizzati dal server** (uguali per tutte le modalità):

```jsonc
{
  "site": { "name": "Blog aziendale", "url": "https://example.com" },
  "posts": [
    {
      "id": 812,
      "title": "Inaugurata la nuova sede", // entità HTML decodificate
      "excerpt": "Testo semplice dell'estratto…", // HTML rimosso
      "content": "Testo semplice del contenuto…", // HTML rimosso, troncato a 3000 caratteri
      "date": "2026-11-12T09:30:00Z",
      "author": "Mario Rossi",
      "categories": ["News"],
      "link": "https://example.com/2026/11/nuova-sede",
      "image": {
        // immagine in evidenza, null se assente
        "url": "https://example.com/wp-content/uploads/…-1536x1024.jpg",
        "width": 1536,
        "height": 1024,
        "alt": "…",
        "sizes": { "medium": "…", "large": "…", "full": "…" },
      },
    },
  ],
}
```

Le immagini vengono caricate dal player direttamente dal sito WordPress, scegliendo la dimensione più adatta al riquadro tra quelle disponibili. ⏭ Fase 2: copia locale delle immagini sul server, per gli schermi senza accesso a internet.

**Proprietà comuni**:

| Prop             | Tipo                           | Default | Note                                                    |
| ---------------- | ------------------------------ | ------- | ------------------------------------------------------- |
| `siteUrl`        | string                         | —       | URL del sito; il form verifica che la REST API risponda |
| `count`          | number                         | `5`     | 1–20                                                    |
| `categories`     | id[]                           | tutte   | scelta da elenco caricato dal sito                      |
| `tags`           | id[]                           | tutti   |                                                         |
| `search`         | string                         | —       |                                                         |
| `mode`           | `list` \| `article` \| `image` | `list`  |                                                         |
| `refreshMinutes` | number                         | `10`    | minimo 5                                                |
| `showQr`         | boolean                        | `false` | QR code con il link all'articolo                        |

**Modalità `list`** — lista di articoli con anteprima:

- ogni riga: immagine in miniatura a sinistra, titolo, data e (opzionale) estratto;
- props: `layout: rows | cards` (righe o card in griglia), `showExcerpt`, `excerptLines` (default 2), `showDate`, `showImage`, `title` (intestazione opzionale, es. "Ultime notizie");
- se gli articoli non stanno nel riquadro vengono mostrati quelli che entrano.

**Modalità `article`** — un articolo per slide, con testo e immagine:

- props: `imagePosition: left | right | top | background` (sfondo = immagine sfocata e scurita dietro il testo), `imageRatio` (default 50%), `textSource: excerpt | content`, `maxLines`, `showDate`, `showAuthor`, `showCategories`;
- il testo si adatta alla dimensione del riquadro e viene troncato con i puntini se troppo lungo.

**Modalità `image`** — l'immagine in evidenza a tutto schermo:

- props: `fit: cover | contain`, `showTitle` (titolo in sovrimpressione su sfumatura scura in basso), `showDate`, `kenBurns`;
- gli articoli senza immagine in evidenza vengono saltati, oppure mostrati come in modalità `article` (prop `fallback: skip | article`).

**Più articoli**: nelle modalità `article` e `image`, in un canale slideshow il widget **si espande** (un articolo = una slide, con durata e transizione del canale); altrove fa scorrere gli articoli al suo interno ogni `rotateMs` (default 8000) con dissolvenza.

Limiti: funziona solo con siti WordPress che hanno la REST API pubblica attiva (default di WordPress). ⏭ Fase 2: autenticazione con application password per contenuti privati, supporto per i custom post type.

### Conto alla rovescia (`countdown`)

| Prop        | Tipo                                        | Default                         |
| ----------- | ------------------------------------------- | ------------------------------- |
| `target`    | data/ora ISO                                | —                               |
| `label`     | string                                      | —                               |
| `units`     | array di `days`/`hours`/`minutes`/`seconds` | tutti                           |
| `afterText` | string                                      | testo mostrato dopo la scadenza |

### Chiama numero (`counter`)

Il numero di un contatore (e/o lo storico delle chiamate), aggiornato in tempo reale quando un operatore chiama il prossimo. Vedi [14](14-contatori.md#widget-chiama-numero-counter).

### QR code (`qrcode`)

| Prop                       | Tipo   | Default      |
| -------------------------- | ------ | ------------ |
| `value`                    | string | —            |
| `foreground`, `background` | colore | nero, bianco |
| `caption`                  | string | —            |

## ⏭ Fase 2 — idee

- Calendario/eventi da feed iCal.
- Tabella da Google Sheets/CSV pubblico.
- Contatore / KPI da un endpoint JSON con percorso del valore.
- Embed YouTube.
- Galleria di immagini da una cartella media o da un tag.
- Widget personalizzati caricati come pacchetti esterni.
