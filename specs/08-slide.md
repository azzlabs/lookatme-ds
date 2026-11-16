# 08 — Slide

Una slide è l'unità di contenuto. Ha un **tipo** e una **config** JSON la cui struttura dipende dal tipo (schema zod discriminato in `shared/`). Ogni slide ha anche nome, tag e durata predefinita.

## Tipi

### `image`

```jsonc
{
  "mediaId": 9,
  "fit": "cover", // cover | contain | fill | none
  "position": "center", // posizione CSS (es. "center", "top left") quando fit = cover/none
  "background": "#000000", // visibile con contain
}
```

### `video`

```jsonc
{
  "mediaId": 12,
  "fit": "cover",
  "muted": true,
  "loop": false, // se la durata della slide supera quella del video
  "playUntilEnd": true, // la durata della slide è quella del video
  "startAtMs": 0, // ⏭ Fase 2: taglio inizio/fine
  "endAtMs": null,
}
```

Il player precarica il video (`preload="auto"`) prima che la slide entri; parte all'inizio della transizione di ingresso.

### `widget`

```jsonc
{
  "widget": "clock", // id nel registro dei widget
  "props": { "format": "HH:mm", "showSeconds": false },
  "background": "transparent",
}
```

Vedi [10](10-widget.md) per i widget disponibili e le loro props.

### `frame`

Pagina web esterna in un `<iframe>`.

```jsonc
{
  "url": "https://example.com/dashboard",
  "refreshIntervalSec": 0, // 0 = mai; altrimenti ricarica l'iframe periodicamente
  "zoom": 1, // scala del contenuto (es. 0.75 per mostrare più contenuto)
  "transparent": false, // sfondo trasparente (serve una pagina con sfondo trasparente)
  "allowScripts": true,
  "preloadMs": 3000, // monta l'iframe in anticipo prima che la slide entri
}
```

Limiti da mostrare nella UI: molti siti impediscono l'inclusione in iframe (`X-Frame-Options`, `frame-ancestors`); in quel caso la pagina resta bianca. Il form ha un bottone "Verifica" che chiede al server se l'URL lo permette (`/api/widgets/check-frame`: controllo di `X-Frame-Options` e `frame-ancestors`, con le stesse protezioni anti-SSRF delle sorgenti dei widget).

Sandbox: `sandbox="allow-scripts allow-same-origin allow-forms"` configurabile; mai `allow-top-navigation`.

### `composition`

Una tela con più livelli posizionati liberamente. Vedi [09](09-editor-composizione.md) per l'editor.

```jsonc
{
  "canvas": {
    "width": 1920,
    "height": 1080,
    "background": { "color": "#000000", "mediaId": 9, "fit": "cover" },
  },
  "layers": [
    {
      "id": "l1", // id locale stabile (nanoid)
      "name": "Dashboard vendite",
      "x": 5,
      "y": 10,
      "w": 60,
      "h": 80, // in percentuale della tela
      "rotation": 0, // gradi
      "opacity": 1,
      "zIndex": 1,
      "radius": 12, // px sulla tela di riferimento
      "shadow": false,
      "hidden": false,
      "locked": false,
      "content": { "type": "frame", "url": "https://…", "transparent": true },
    },
    {
      "id": "l2",
      "x": 70,
      "y": 5,
      "w": 25,
      "h": 20,
      "zIndex": 2,
      "content": { "type": "widget", "widget": "clock", "props": {} },
    },
    {
      "id": "l3",
      "x": 70,
      "y": 30,
      "w": 25,
      "h": 60,
      "zIndex": 3,
      "content": { "type": "slide", "slideId": 21 },
    },
  ],
}
```

Il `content` di un livello può essere:

| `type`   | Contenuto                                                                                                                                                                                       |
| -------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `image`  | stessa config della slide `image`                                                                                                                                                               |
| `video`  | stessa config della slide `video`                                                                                                                                                               |
| `widget` | stessa config della slide `widget`                                                                                                                                                              |
| `frame`  | stessa config della slide `frame`                                                                                                                                                               |
| `text`   | testo formattato: `{ html, fontFamily, fontSize, color, align, verticalAlign, padding, background }` (sottoinsieme sanificato di HTML: grassetto, corsivo, sottolineato, link, a capo, elenchi) |
| `shape`  | `{ shape: "rect" \| "ellipse", fill, stroke, strokeWidth }`                                                                                                                                     |
| `slide`  | riferimento a un'altra slide esistente (`slideId`), che viene disegnata dentro il riquadro                                                                                                      |

Le coordinate in **percentuale** rendono la composizione indipendente dalla risoluzione; la tela ha comunque una risoluzione di riferimento (le dimensioni in px di font, bordi e raggi si riferiscono a quella e scalano insieme alla tela).

Regole:

- Le slide incluse con `type: "slide"` vengono registrate in `slide_refs`; niente cicli; profondità massima 3 (contando sia i livelli sopra sia quelli sotto la slide salvata). Gli errori indicano il livello: `config.layers.<i>.content.slideId`.
- Il testo dei livelli `text` viene **ricostruito** dal server al salvataggio (e di nuovo dal client prima di disegnarlo) con un sanificatore senza DOM in `shared/` (`sanitizeHtml`): ammessi solo `b, i, u, s, a, br, p, div, ul, ol, li`, nessun attributo tranne `href` http(s)/mailto; il resto diventa testo o viene scartato (`script`, `style`, …).
- I widget dei livelli sono convalidati con lo schema del widget (errori in `config.layers.<i>.content.props.<campo>`); i media con il tipo giusto (`config.layers.<i>.content.mediaId`, `config.canvas.background.mediaId`).
- Nei livelli i video non decidono la durata: `playUntilEnd` è ignorato e conta `loop` (attivo di default per i livelli nuovi).
- Se una slide inclusa è un video con `playUntilEnd`, la durata della composizione **non** cambia (conta quella della composizione).
- Una slide inclusa di tipo `composition` viene scalata nel riquadro mantenendo le proporzioni della sua tela.

## Durata

- `default_duration_ms` sulla slide (default 10 s).
- Sovrascrivibile per elemento del canale (vedi [07](07-canali.md#durate)).
- Per i video con `playUntilEnd` vale la durata del video.

## Tag

- Ogni slide può avere un numero qualsiasi di tag (tabelle `tags` e `slide_tags`).
- I tag si assegnano: nel form della slide (campo con autocompletamento che crea il tag se non esiste), con le azioni bulk, e automaticamente dalle [importazioni](13-importazioni.md).
- Nella libreria i tag compaiono come badge colorati sulle card, e in un pannello laterale con il numero di slide per tag: click su un tag = filtro.
- Filtro per più tag con modalità **"almeno uno"** (`any`) o **"tutti"** (`all`); filtro "senza tag".
- **Gestione tag** (pagina Contenuti › Tag): lista paginata con nome, colore, numero di slide; rinomina, cambia colore, unisci in un altro tag, elimina (anche in blocco).

## Azioni bulk

Nella libreria slide (vista griglia e vista tabella) ogni slide ha una casella di selezione.

### Selezione

- Click sulla casella; **Shift+click** seleziona l'intervallo; casella nell'intestazione = tutta la pagina.
- Dopo aver selezionato la pagina compare il link **"Seleziona tutti i 132 risultati"**: la selezione diventa "tutti quelli che rispettano i filtri attuali" (anche quelli nelle altre pagine), con la possibilità di togliere singoli elementi.
- Il modo tipico: filtrare per tag → "seleziona tutti" → azione.
- La selezione resta valida cambiando pagina; si azzera cambiando i filtri (con avviso).

### Barra delle azioni

Quando c'è almeno un elemento selezionato compare una barra sopra la lista ("24 slide selezionate") con:

| Azione                     | Dettagli                                                                                        |
| -------------------------- | ----------------------------------------------------------------------------------------------- |
| Aggiungi tag               | scelta di tag esistenti o nuovi                                                                 |
| Rimuovi tag                | mostra solo i tag presenti nella selezione                                                      |
| Sostituisci tag            |                                                                                                 |
| Aggiungi a canale          | scelta del canale, all'inizio o alla fine, durata opzionale                                     |
| Rimuovi da canale          | da un canale scelto o da tutti                                                                  |
| Imposta durata predefinita | in secondi                                                                                      |
| Modifica visualizzazione   | adattamento, sfondo, posizione (solo immagini e video)                                          |
| Duplica                    |                                                                                                 |
| Elimina                    | con conferma; se alcune slide sono in uso mostra quante e offre "rimuovi dai canali ed elimina" |

Le azioni distruttive chiedono conferma indicando il numero di elementi. Al termine un toast riporta il risultato ("22 slide aggiornate, 2 saltate") con il dettaglio di quelle saltate.

## Thumbnail

- `image`/`video`: la thumbnail del media.
- `widget`: icona e nome del widget sui suoi colori di sfondo e testo.
- `frame`: l'immagine di anteprima che il sito dichiara per la condivisione (`og:image`, `twitter:image`), scaricata dal server in background al salvataggio (con le protezioni anti-SSRF) e rigenerata quando cambia l'indirizzo; senza, l'icona del tipo. Una cattura vera dell'iframe non è possibile: il browser non permette di leggere il contenuto di pagine di altri domini.
- `composition`: schema della tela (sfondo, con la miniatura dell'immagine di sfondo, e riquadri colorati per tipo di livello).
- ⏭ Fase 2: cattura dell'anteprima di widget e composizioni (es. rendering lato server con un browser headless).

## Renderer

`client/src/render/SlideRenderer.tsx` riceve una slide risolta (con media e slide incluse) e una dimensione, e la disegna. Lo usano:

- il player (dentro `ChannelRenderer`);
- l'anteprima dei canali e delle slide in dashboard;
- l'editor di composizione (in modalità modifica, con maniglie sopra i livelli).

Proprietà richieste al renderer:

- `active: boolean` — i video partono e i widget animati si aggiornano solo quando la slide è attiva;
- `onReady()` — chiamata quando i media sono caricati, per sapere quando si può far partire la transizione;
- `onEnded()` — per i video con `playUntilEnd`;
- `onError(err)`.
