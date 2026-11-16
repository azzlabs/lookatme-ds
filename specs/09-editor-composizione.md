# 09 — Editor di composizione

Editor visuale a pagina intera per creare e modificare slide di tipo `composition` (vedi [08](08-slide.md#composition)). Esempio tipico: un'immagine di sfondo con sopra un iframe trasparente e un widget orologio.

## Layout dell'editor

```
┌──────────────────────────────────────────────────────────────────────┐
│ ← Slide  │ Nome slide ✎ │ ↶ ↷ │ 🔍 50% ▾ │ ▦ griglia │ ▶ Anteprima │ Salva │
├──────────┬──────────────────────────────────────────────┬────────────┤
│ AGGIUNGI │                                              │ PROPRIETÀ  │
│ 🖼 Immagine│        ┌──────────────────────────┐          │            │
│ 🎞 Video   │        │    TELA (scalata)         │          │ Posizione  │
│ 🧩 Widget  │        │   ┌────────┐   ┌──────┐  │          │ X Y W H    │
│ 🌐 Frame   │        │   │ layer  │   │clock │  │          │ Rotazione  │
│ T Testo   │        │   └────────┘   └──────┘  │          │ Opacità    │
│ ▭ Forma   │        └──────────────────────────┘          │ Raggio     │
│ ⧉ Slide   │                                              │ ─────────  │
│ ▦ Griglia │                                              │ Contenuto  │
├──────────┤                                              │ (form per  │
│ LIVELLI  │                                              │  tipo)     │
│ 👁 🔒 clock │                                              │            │
│ 👁 🔒 frame │                                              │            │
│ 👁 🔒 sfondo│                                              │            │
└──────────┴──────────────────────────────────────────────┴────────────┘
```

- **Barra superiore**: torna alla libreria, nome della slide, annulla/ripeti, zoom (adatta, 25–200%), mostra griglia/guide, anteprima, salva (con indicatore di modifiche non salvate).
- **Pannello sinistro, in alto**: palette dei tipi di livello da aggiungere (click = aggiunge al centro; trascinamento = aggiunge nel punto di rilascio).
- **Pannello sinistro, in basso**: elenco dei livelli dal più alto al più basso; trascinabili per cambiare l'ordine (z-index); per ciascuno icona del tipo, nome modificabile, occhio (nascondi), lucchetto (blocca).
- **Centro**: la tela alla risoluzione di riferimento, scalata per entrare nello spazio disponibile; sfondo a scacchi fuori dalla tela.
- **Pannello destro**: proprietà del livello selezionato (o della tela se nessun livello è selezionato: risoluzione, colore e immagine di sfondo).

## Interazioni sulla tela

- Click per selezionare; Shift+click per selezione multipla; trascinamento su area vuota per selezione a rettangolo.
- Trascinare per spostare; 8 maniglie per ridimensionare; maniglia di rotazione sopra il riquadro.
- Shift durante il ridimensionamento: mantiene le proporzioni. Alt: ridimensiona dal centro.
- **Snap**: ai bordi e al centro della tela, ai bordi e ai centri degli altri livelli (guide magenta), e alla griglia se attiva (passo configurabile, default 1% o 8px).
- Frecce: sposta di 1px; Shift+frecce: 10px.
- Doppio click su un livello testo: modifica del testo in linea. Sugli altri livelli il doppio click porta al campo principale del contenuto nel pannello proprietà (es. il testo del widget Testo). Il doppio click è riconosciuto dall'editor (due pressioni sullo stesso livello entro 400 ms), non dall'evento `dblclick` del browser, che con la cattura del puntatore non arriva in modo affidabile.
- Sulla tela la selezione del testo del browser è disattivata (tranne durante la modifica di un testo), così trascinando i livelli non si evidenzia nulla.
- I livelli `frame` e `widget` nell'editor sono disegnati **dal vivo** ma con gli eventi del puntatore disattivati (un velo trasparente sopra), così si possono selezionare e spostare.

## Pannello proprietà

**Comuni a tutti i livelli**: nome, X, Y, larghezza, altezza (in px della tela di riferimento; salvati come percentuale), rotazione, opacità, raggio degli angoli, ombra, bloccato, nascosto.

**Specifiche per contenuto**:

- _Immagine/Video_: scelta dalla libreria media (modale con upload), fit, posizione; per i video muto/loop.
- _Widget_: scelta del widget e form delle sue props generato dallo schema (vedi [10](10-widget.md)).
- _Frame_: URL, zoom, trasparente, intervallo di ricarica, bottone "Verifica".
- _Testo_: editor di testo con grassetto/corsivo/sottolineato/link/elenchi, font, dimensione, colore, allineamento orizzontale e verticale, padding, sfondo.
- _Forma_: tipo, riempimento, bordo.
- _Slide_: scelta di una slide esistente (escludendo quelle che creerebbero un ciclo), con link "Apri slide".

## Strumento griglia

Il bottone **Griglia** apre una modale per dividere la tela (o il livello selezionato) in N colonne × M righe con gap e margini; crea N×M livelli segnaposto (forme vuote) che poi si possono convertire in altro contenuto ("Sostituisci con…" nel menu contestuale). È un modo veloce per fare composizioni a griglia, ma il risultato sono normali livelli liberi.

Preset rapidi: 2 colonne, 3 colonne, 2×2, "principale + barra laterale" (70/30), "principale + ticker in basso" (85/15).

## Menu contestuale (tasto destro)

Taglia, copia, incolla, duplica, elimina; porta in primo piano / avanti / indietro / in fondo; allinea (sinistra, centro, destra, alto, centro, basso — rispetto alla tela o alla selezione); distribuisci (con 3+ livelli); "Adatta alla tela"; "Sostituisci con…"; blocca/sblocca.

## Scorciatoie da tastiera

| Tasti                         | Azione                          |
| ----------------------------- | ------------------------------- |
| Ctrl/⌘+Z, Ctrl/⌘+Shift+Z      | annulla, ripeti                 |
| Ctrl/⌘+C, X, V, D             | copia, taglia, incolla, duplica |
| Canc / Backspace              | elimina                         |
| Ctrl/⌘+S                      | salva                           |
| Ctrl/⌘+A                      | seleziona tutto                 |
| Ctrl/⌘+] / [                  | avanti / indietro di un livello |
| Maiusc+Ctrl/⌘+] / [           | in primo piano / in fondo       |
| Invio (su un testo)           | modifica il testo               |
| Frecce, Maiusc+frecce         | sposta di 1 px, di 10 px        |
| Maiusc durante lo spostamento | solo in orizzontale o verticale |
| Maiusc sulla rotazione        | a scatti di 15°                 |
| Esc                           | deseleziona                     |
| Ctrl/⌘ + rotella, Ctrl/⌘+0    | zoom, adatta                    |
| Spazio + trascina             | sposta la vista                 |

## Stato e salvataggio

- Lo stato dell'editor è un unico documento (la `config` della composizione) gestito con un reducer; annulla/ripeti tengono le ultime 100 versioni (le modifiche continue durante un trascinamento contano come un solo passo).
- Il salvataggio fa `PUT /api/slides/:id`. Se il server segnala un ciclo o una config non valida, l'errore viene mostrato sul livello interessato.
- Bozza locale in `localStorage` ogni 10 s, proposta al ripristino se la pagina viene chiusa con modifiche non salvate.
- ⏭ Fase 2: blocco di modifica concorrente (avviso se un altro utente ha la stessa slide aperta).

## Anteprima

Il bottone **Anteprima** apre la composizione in una modale a tutto schermo usando `SlideRenderer` in modalità player (video in riproduzione, widget attivi, nessuna maniglia).

## Requisiti tecnici

- Sposta/ridimensiona/ruota sono implementati **su pointer events**, senza librerie esterne (`client/src/admin/pages/slides/composition/`):
  - `model.ts`: geometria pura e testata (ridimensionamento anche con rotazione, mantenendo fermo il punto opposto alla maniglia o il centro; snap a linee e griglia; allinea, distribuisci; celle della griglia e preset);
  - `history.ts`: reducer di annulla/ripeti (100 versioni; un trascinamento è un passo; modifiche ravvicinate a uno stesso campo si fondono in un passo);
  - `ops.ts`: operazioni sul documento (aggiungi, elimina, ordina, duplica…).
- Durante la modifica i livelli sono in **px della tela di riferimento** e l'ordine dell'array è l'ordine di disegno; al salvataggio diventano percentuali (4 decimali) e `zIndex` = posizione. Cambiando risoluzione della tela i livelli restano in proporzione.
- Lo snap usa i riquadri dei livelli (anche ruotati) e la tela; il ridimensionamento aggancia i bordi solo senza rotazione. Griglia con passo 8, 16, 32 o 64 px.
- I contenuti sono disegnati dal vivo con lo stesso renderer del player (`render/composition/`) e non ricevono eventi del puntatore: sopra ogni livello c'è un velo trasparente che li riceve. I livelli bloccati non si selezionano dalla tela (solo dall'elenco).
- Appunti in `localStorage`: si può copiare e incollare tra composizioni diverse (con media e slide incluse); le slide che creerebbero un ciclo non vengono incollate.
- Errori del server sui livelli (`config.layers.<i>…`): il livello viene evidenziato in rosso nella tela e nell'elenco e selezionato, con il messaggio nel pannello proprietà.
- Desktop solo (larghezza minima 1024px): sotto, un messaggio invita a usare uno schermo più grande.
- Lo strumento griglia crea forme segnaposto (bordo tratteggiato, riempimento trasparente); con un livello selezionato divide quel livello invece della tela.
- La miniatura nella libreria è uno schema della tela (sfondo e riquadri colorati per tipo di livello); ⏭ Fase 2: cattura dell'anteprima.
