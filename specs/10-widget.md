# 10 — Widget

Un widget è un componente React che disegna contenuto dinamico (orologio, meteo, notizie, ...) all'interno di una slide o di un livello di composizione.

## Registro dei widget

Ogni widget è definito in `client/src/render/widgets/<id>/` e registrato in un registro centrale:

```ts
interface WidgetDefinition<P> {
  id: string; // "clock"
  name: string; // "Orologio"
  description: string;
  icon: LucideIcon; // da lucide-react
  propsSchema: ZodType<P>; // in shared/, validato anche dal server
  defaultProps: P;
  minSize?: { w: number; h: number }; // px sulla tela di riferimento
  dataSource?: (props: P) => DataSourceRef | null; // { source: "weather" | "feed" | "wordpress", params }
  expand?: (props: P, data: unknown) => P[] | null; // se il widget si espande in più slide nello slideshow
  Component: React.FC<WidgetProps<P>>;
  // ⏭ Fase 2: PropsEditor personalizzato se il form generato non basta
}

interface WidgetProps<P> {
  props: P;
  width: number;
  height: number; // dimensioni del riquadro
  active: boolean; // false = la slide non è visibile, il widget può sospendersi
  timezone: string; // fuso orario globale, dal manifest
  data?: unknown; // ultimi dati della sorgente, se il widget ne usa una
  onReady(): void;
  onError(err: Error): void;
}
```

- Lo **schema zod** serve a: validare la config sul server, generare automaticamente il form delle proprietà nella dashboard (testo, numero, select, colore, switch, posizione geografica), applicare i default.
- I widget devono adattarsi alla dimensione del riquadro: testi in unità relative (es. `font-size` calcolata da `height`) e layout con container queries.
- Nessun widget fa chiamate dirette a servizi esterni né richieste periodiche: i dati li scarica il server (vedi [03](03-api-server.md#dati-dei-widget)).
  - Sul **player** i dati arrivano via WebSocket (`widget:data`) e vengono passati al widget nella prop `data`; quando cambiano il widget si aggiorna da solo.
  - In **dashboard** (anteprima, editor) un hook `useWidgetData` li chiede via REST a `/api/widgets/data/:source`.
- **Espansione**: se un widget definisce `expand`, in un canale slideshow il player chiama `expand(props, data)` e sostituisce l'elemento con una slide per ogni risultato (es. un articolo per slide). Quando arrivano nuovi dati la sequenza viene ricalcolata al giro successivo. Vedi [07](07-canali.md#slide-che-si-espandono).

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

Testo formattato (stesso editor dei livelli testo) con opzione **ticker**: scorrimento orizzontale continuo a velocità configurabile.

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
