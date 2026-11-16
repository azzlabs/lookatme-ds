# 07 — Canali

Un canale è una **collezione ordinata di slide** più i **metadati di visualizzazione** che dicono al player come mostrarle. Lo stesso canale può essere assegnato a più schermi.

## Elementi del canale

Ogni elemento (`channel_slides`) ha:

- la slide di riferimento (la stessa slide può comparire più volte);
- la posizione;
- la **durata** (opzionale: se assente vale quella predefinita della slide);
- attivo/disattivo;
- una **finestra di validità** opzionale (`validFrom`/`validTo`), per contenuti temporanei.

Gli elementi di un canale **non sono paginati**, perché vanno riordinati trascinandoli: ha comunque un campo di **ricerca/filtro** (per nome, tipo e tag) che evidenzia o restringe gli elementi mostrati; con un filtro attivo il trascinamento è disattivato e si riordina con "sposta in cima / in fondo". Per canali con molte centinaia di slide le righe fuori vista non vengono impaginate né disegnate (`content-visibility: auto`) e le miniature si caricano solo quando servono: il trascinamento resta disponibile su tutta la lista.

Selezione multipla degli elementi (stesse regole delle liste: casella, Shift+click, tutti) con azioni bulk: imposta durata, ripristina durata predefinita, attiva, disattiva, rimuovi dal canale.

## Durate

Ogni elemento del canale ha la propria durata, usata dallo slideshow (e dalla modalità `rotate-cells` della griglia).

- Nella lista degli elementi ogni riga ha un campo **Durata** in secondi (passo 0,5 s). Se vuoto, mostra in grigio la durata predefinita della slide che verrà usata.
- In cima alla lista c'è un campo **"Durata"** unico con il bottone **"Applica a tutte"**: imposta quella durata su tutti gli elementi del canale. Se ci sono elementi selezionati, il bottone diventa **"Applica alle selezionate"**.
- Casella "Includi i video che durano fino alla fine" (disattivata di default): senza spunta, i video con `playUntilEnd` mantengono la durata del video.
- Bottone **"Ripristina predefinite"**: svuota le durate degli elementi (tornano a quella della slide).
- In fondo alla lista: numero di slide attive e **durata totale di un giro** del canale.

Durata dei video: se la slide video ha `playUntilEnd: true`, la durata effettiva è quella del video, a meno che sull'elemento sia stata applicata una durata esplicita con la casella sopra.

## Slide che si espandono

Alcuni widget mostrano una sequenza di contenuti (es. il widget WordPress in modalità "articolo" o "immagine", vedi [10](10-widget.md#wordpress-wordpress)). In un canale **slideshow** questi elementi si **espandono**: ogni contenuto diventa una slide a sé nella sequenza, con la durata dell'elemento e la transizione del canale. Negli altri contesti (griglia, scroll, livello di una composizione) il widget fa invece scorrere i contenuti al proprio interno.

## Layout

Il campo `layout` sceglie la modalità; `layoutOptions` contiene le opzioni specifiche, validate da uno schema zod discriminato su `layout`.

### 1. Slideshow

Una slide alla volta, a schermo intero, con transizione tra una e l'altra.

| Opzione        | Tipo    | Default       | Note                                                                                                                         |
| -------------- | ------- | ------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| `transition`   | enum    | `fade`        | `none`, `fade`, `slide-left`, `slide-right`, `slide-up`, `slide-down`, `zoom-in`, `zoom-out`, `push-left`, `push-up`, `flip` |
| `transitionMs` | number  | `800`         | 0–3000                                                                                                                       |
| `easing`       | enum    | `ease-in-out` | `linear`, `ease`, `ease-in`, `ease-out`, `ease-in-out`                                                                       |
| `order`        | enum    | `sequential`  | `sequential`, `shuffle` (rimescola a ogni giro, senza ripetere la stessa slide due volte di fila)                            |
| `kenBurns`     | boolean | `false`       | zoom/pan lento sulle slide immagine                                                                                          |
| `showProgress` | boolean | `false`       | barra di avanzamento sottile in basso                                                                                        |

La durata di ogni slide è quella dell'elemento del canale (vedi [Durate](#durate)).

Differenza tra `slide-*` e `push-*`: in `slide` la nuova slide entra sopra quella vecchia, in `push` la nuova spinge fuori la vecchia.

Si può impostare una transizione diversa su un singolo elemento del canale (⏭ Fase 2: campo `transition` su `channel_slides`).

Implementazione: due "slot" sovrapposti (corrente e successivo); la successiva viene montata e precaricata prima della transizione; le animazioni usano solo `transform` e `opacity`.

### 2. Scroll

Le slide sono messe una dopo l'altra in una striscia che scorre in continuo (tipo ticker o tabellone).

| Opzione         | Tipo   | Default | Note                                                                                                                                                        |
| --------------- | ------ | ------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `direction`     | enum   | `up`    | `up`, `down`, `left`, `right`                                                                                                                               |
| `speed`         | number | `60`    | pixel al secondo (sulla risoluzione di riferimento)                                                                                                         |
| `gap`           | number | `0`     | spazio in pixel tra le slide                                                                                                                                |
| `itemSize`      | enum   | `fit`   | `fit`: ogni slide occupa tutta la larghezza (scroll verticale) o altezza (orizzontale) mantenendo le proporzioni; `fixed`: dimensione fissa in `itemSizePx` |
| `itemSizePx`    | number | `540`   | con `itemSize: fixed`                                                                                                                                       |
| `pauseOnEachMs` | number | `0`     | se > 0 lo scorrimento si ferma quando una slide è perfettamente inquadrata, per quel tempo                                                                  |

- Ciclo continuo senza salti: la striscia viene ripetuta quanto basta a coprire l'area e riparte da capo quando la prima copia è uscita.
- Con `itemSize: fit` la lunghezza di ogni slide viene dalle sue proporzioni (media di immagini e video, tela delle composizioni); per widget e pagine web si usano quelle dello schermo.
- La durata degli elementi è ignorata: conta la velocità. Con `pauseOnEachMs` ogni slide si ferma per quel tempo quando il suo inizio arriva all'inizio dell'area.
- Animazione con `requestAnimationFrame` + `translate3d`, senza re-render React per fotogramma.
- Le slide sono attive (video in riproduzione, widget aggiornati) solo quando sono visibili (`IntersectionObserver`); i video sono sempre muti e ripetono.
- Lo stato dello schermo riporta la slide all'inizio dell'area; "Avanti" e "Indietro" portano all'inizio della slide successiva o precedente.

### 3. Grid

Più slide visibili contemporaneamente, disposte in una griglia.

| Opzione          | Tipo   | Default       | Note                                                     |
| ---------------- | ------ | ------------- | -------------------------------------------------------- |
| `columns`        | number | `2`           | 1–6                                                      |
| `rows`           | number | `2`           | 1–6                                                      |
| `gap`            | number | `16`          | px                                                       |
| `padding`        | number | `16`          | px                                                       |
| `cellBackground` | string | `transparent` | colore delle celle                                       |
| `cellRadius`     | number | `0`           | px                                                       |
| `fit`            | enum   | `cover`       | come le slide si adattano alla cella: `cover`, `contain` |
| `overflow`       | enum   | `paginate`    | cosa fare se ci sono più slide che celle                 |
| `pageDurationMs` | number | `15000`       | con `paginate`                                           |
| `transition`     | enum   | `fade`        | transizione tra pagine o nelle celle                     |

Valori di `overflow`:

- **`paginate`**: le slide si dividono in pagine da `columns × rows`; le pagine si alternano con la transizione scelta ogni `pageDurationMs`.
- **`rotate-cells`**: ogni cella ruota in modo indipendente tra le slide che le spettano (assegnate a giro: slide _i_ → cella _i mod celle_), ciascuna con la propria durata; i cambi delle celle sono sfalsati.

Se le slide sono meno delle celle, le celle vuote restano con `cellBackground`.

- `transitionMs` (default 800) è la durata della transizione tra pagine o nelle celle.
- `fit` vale per immagini e video; le composizioni mantengono le proporzioni della loro tela; widget e pagine web riempiono la cella. I video sono muti e ripetono.
- Con `rotate-cells` il primo cambio della cella _i_ arriva dopo la durata della sua slide più una frazione _i/celle_ di essa, così i cambi non sono simultanei.
- Lo stato dello schermo riporta la prima slide della pagina; "Avanti" e "Indietro" cambiano pagina.
- Il widget WordPress non si espande: fa scorrere gli articoli al suo interno.

> ⏭ Fase 2: griglie irregolari (celle che occupano più righe o colonne), definite con un piccolo editor di aree come per le composizioni.

## Opzioni comuni

| Opzione      | Default   | Note                                                                                                                                  |
| ------------ | --------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| `background` | `#000000` | colore dietro le slide                                                                                                                |
| `overlay`    | `null`    | id di una slide (di solito una composizione o un widget) sempre visibile sopra il canale, es. logo + orologio in un angolo (⏭ Fase 2) |

## Anteprima

L'editor del canale mostra un'anteprima che usa esattamente `ChannelRenderer` del player, alla risoluzione scelta (selettore 16:9, 9:16, 4:3 o quella di uno schermo specifico), con controlli play/pausa, avanti/indietro e un indicatore della slide corrente.
