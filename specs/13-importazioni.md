# 13 — Importazioni (PDF e immagini in blocco)

Le importazioni servono a creare **molte slide in un colpo solo** a partire da file:

- **PDF**: ogni pagina diventa un'immagine e per ogni pagina viene creata una slide di tipo `image`;
- **Immagini in blocco**: per ogni immagine caricata viene creata una slide di tipo `image`.

In entrambi i casi tutte le slide create ricevono un **tag dell'importazione**, così si possono ritrovare, selezionare e modificare in blocco (vedi [08](08-slide.md#azioni-bulk)).

## Flusso

```
[Dashboard]                                         [Server]
1. sceglie file e opzioni
2. POST /api/imports  ───────────────────────────▶  crea import (uploading) + tag
3. POST /api/imports/:id/files  (n volte) ───────▶  salva i file in DATA_DIR/imports/<id>/
4. POST /api/imports/:id/start  ─────────────────▶  stato queued → coda di elaborazione
                                                     per ogni pagina/file:
                                                       → crea media (+ thumbnail)
                                                       → crea slide image + tag
                                                       → (opzionale) aggiunge al canale
5. ◀── WS import:progress (ogni elemento) ────────
6. ◀── WS import:progress (completed) + notification
```

- L'utente può chiudere la finestra dopo il punto 4: l'importazione continua sul server e a fine lavoro arriva una notifica nella campanella.
- I file originali in `DATA_DIR/imports/<id>/` vengono cancellati al termine dell'elaborazione (il PDF non viene conservato).

## Opzioni

Comuni a PDF e immagini:

| Opzione            | Default                                                                       | Note                                                                                                                |
| ------------------ | ----------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------- |
| `tagName`          | PDF: nome del file senza estensione. Immagini: `Caricamento 15/11/2026 14:30` | si può scegliere un tag esistente (autocompletamento) o crearne uno nuovo; se il nome esiste già si usa quel tag    |
| `extraTagIds`      | `[]`                                                                          | altri tag da assegnare a tutte le slide                                                                             |
| `slideNamePattern` | PDF: `{name} — p. {page}`. Immagini: `{filename}`                             | segnaposto: `{name}` (nome importazione), `{filename}` (senza estensione), `{page}`, `{index}` (1, 2, 3…), `{date}` |
| `durationMs`       | `10000`                                                                       | durata predefinita delle slide create                                                                               |
| `fit`              | PDF: `contain`. Immagini: `cover`                                             |                                                                                                                     |
| `background`       | PDF: `#ffffff`. Immagini: `#000000`                                           | visibile con `contain`                                                                                              |
| `channelId`        | —                                                                             | ⏭ M3 (con i canali). Se impostato, le slide vengono aggiunte al canale nell'ordine dell'importazione                |
| `channelPosition`  | `end`                                                                         | ⏭ M3. `start` \| `end`                                                                                              |

Solo PDF:

| Opzione                       | Default       | Note                                                                                                                                 |
| ----------------------------- | ------------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| `pages`                       | tutte         | intervalli tipo `1-5, 8, 10-12`                                                                                                      |
| `targetWidth`, `targetHeight` | `1920 × 1080` | riquadro in cui viene adattata ogni pagina; preimpostazioni: Full HD orizzontale/verticale, 4K, risoluzione di uno schermo esistente |
| `quality`                     | `standard`    | `standard` = la pagina riempie il riquadro; `alta` = 2× (per schermi 4K o testo piccolo)                                             |

## Elaborazione

### PDF

- Rendering con **`pdfjs-dist`** (build per Node) su **`@napi-rs/canvas`**: entrambi senza dipendenze di sistema e con licenze permissive. L'immagine risultante viene convertita da `sharp` in WebP (qualità 90) e salvata come media.
- La scala di ogni pagina si calcola in modo che la pagina entri nel riquadro `targetWidth × targetHeight` (× 2 con qualità alta), mantenendo le proporzioni: pagine orizzontali e verticali nello stesso PDF sono gestite correttamente.
- Gira in un **worker thread** per non bloccare il server; una importazione alla volta, pagine in sequenza (pagina per pagina, così la memoria resta bassa anche con PDF grandi).
- PDF protetti da password o danneggiati → importazione `failed` con messaggio chiaro.
- Limiti: `MAX_UPLOAD_MB` per il file, massimo 300 pagine (variabile `IMPORT_MAX_PDF_PAGES`).

### Immagini

- Formati come per i media (JPEG, PNG, WebP, GIF, SVG). ⏭ Fase 2: anche video, che diventano slide `video` con `playUntilEnd`.
- Ordine: nome del file in **ordine naturale** (`img2` prima di `img10`), così si controlla l'ordine nel canale rinominando i file. L'utente può anche riordinare le anteprime prima di avviare.
- Le immagini con metadati EXIF di rotazione vengono raddrizzate.
- Se un'immagine identica (stesso checksum) esiste già, il media viene riusato, ma la slide viene comunque creata.
- Limite: 500 file per importazione.

### Errori

- Un file o una pagina che fallisce non blocca gli altri: l'errore viene registrato in `imports.errors` e l'importazione termina come `completed_with_errors`.
- **Annullamento**: si ferma dopo l'elemento in corso; slide e media già creati restano (si possono eliminare in blocco filtrando per tag).
- Se il server si riavvia durante un'elaborazione, all'avvio l'importazione riprende dal primo elemento non ancora elaborato.

## Interfaccia

### Avvio

Nella libreria slide il bottone **"Importa"** (accanto a "Nuova slide") apre una finestra con due schede, **PDF** e **Immagini**:

1. **File**: area di trascinamento. Per il PDF mostra nome, dimensione e numero di pagine (letto nel browser con pdf.js); per le immagini una griglia di anteprime riordinabile, con possibilità di togliere singoli file.
2. **Opzioni**: tag (precompilato), tag aggiuntivi, nome delle slide con anteprima del risultato ("Listino — p. 1"), durata, adattamento e sfondo, aggiungi a canale; per il PDF anche pagine e risoluzione.
3. **Avanzamento**: prima la barra di caricamento per file, poi quella di elaborazione ("Pagina 12 di 40"). Bottoni "Annulla" e "Continua in background".
   I file vengono caricati uno per richiesta (3 in parallelo) con avanzamento per file; un file rifiutato (es. non è un'immagine) non blocca gli altri.
4. **Riepilogo**: "Create 40 slide con il tag _Listino_", eventuali errori, e i bottoni **"Vedi slide"** (apre la libreria filtrata per quel tag) e **"Apri canale"** (se scelto).

### Storico

Pagina **Contenuti › Importazioni**: lista paginata e filtrabile (tipo, stato) con nome, tag, numero di slide create, errori, autore, data. Dal dettaglio: elenco delle slide create, errori, "Vedi slide" ed "Elimina importazione" (con opzione "elimina anche le slide e i media creati").
