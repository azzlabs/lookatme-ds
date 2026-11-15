# 05 — Dashboard UI

L'aspetto grafico riprende il tema **SB Admin 2** di Start Bootstrap (Bootstrap 4, MIT): sidebar verticale con gradiente blu, topbar bianca, contenuto su fondo grigio chiaro, card con ombra leggera, font Nunito. Lo ricreiamo con **Tailwind CSS v4**, senza Bootstrap né jQuery, usando componenti React nostri.

Riferimento: <https://startbootstrap.com/theme/sb-admin-2> — sorgenti <https://github.com/StartBootstrap/startbootstrap-sb-admin-2>.

## Token di design

Da definire in `client/src/ui/theme.css` con `@theme`, così diventano classi Tailwind (`bg-primary`, `text-gray-800`, ...).

### Colori

| Token          | Valore    | Uso                                           |
| -------------- | --------- | --------------------------------------------- |
| `primary`      | `#4e73df` | colore principale, link, bottoni, sidebar     |
| `primary-dark` | `#224abe` | fine del gradiente della sidebar, hover       |
| `secondary`    | `#858796` | testo secondario, bottoni neutri              |
| `success`      | `#1cc88a` | stato online, conferme                        |
| `info`         | `#36b9cc` | informazioni, bottone "Salva"                 |
| `warning`      | `#f6c23e` | avvisi                                        |
| `danger`       | `#e74a3b` | errori, eliminazioni, stato offline           |
| `light`        | `#f8f9fc` |                                               |
| `dark`         | `#5a5c69` |                                               |
| `gray-100`     | `#f8f9fc` | sfondo dell'area contenuti, header delle card |
| `gray-200`     | `#eaecf4` |                                               |
| `gray-300`     | `#dddfeb` |                                               |
| `gray-400`     | `#d1d3e2` | bordi degli input                             |
| `gray-500`     | `#b7b9cc` |                                               |
| `gray-600`     | `#858796` | testo del corpo                               |
| `gray-700`     | `#6e707e` |                                               |
| `gray-800`     | `#5a5c69` | titoli                                        |
| `gray-900`     | `#3a3b45` |                                               |
| `border`       | `#e3e6f0` | bordi di card, tabelle, divisori              |

### Tipografia

- Font: **Nunito** (pesi 300, 400, 600, 700, 800, 900) via `@fontsource/nunito`, con fallback system-ui.
- Testo base 1rem, colore `gray-600`; titoli `gray-800`.
- Titolo di pagina: `text-[1.75rem]` (h3), peso 400, `text-gray-800`, `mb-4`.
- Etichette piccole maiuscole: `text-xs` (0.7rem), peso 800, uppercase, `tracking-wide`.

### Forme e ombre

- Raggio: `0.35rem` per card, bottoni, input (`--radius-default`).
- Ombra card: `0 .15rem 1.75rem 0 rgba(58,59,69,.15)` (`shadow-card`).
- Ombra piccola: `0 .125rem .25rem 0 rgba(58,59,69,.2)` (`shadow-sm`).

### Icone

**Lucide** tramite `lucide-react` (import per singola icona, tree-shaking). Dimensioni: 16px nei link della sidebar e nei bottoni, 32px nelle `StatCard`, 48px negli stati vuoti; `strokeWidth` 2 (2.5 nelle `StatCard` per avvicinarsi al peso delle icone solid del tema).

## Layout

```
┌────────────┬───────────────────────────────────────────────────┐
│  SIDEBAR   │ TOPBAR (bianca, h 4.375rem, ombra)                │
│  14rem     │  [☰]                    [🔔] │ Nome Utente (avatar)│
│  gradiente ├───────────────────────────────────────────────────┤
│  primary   │ CONTENUTO (bg gray-100, padding 1.5rem)           │
│            │  Titolo pagina                    [Azione]        │
│  ◆ LOGO    │  ┌──────────┐┌──────────┐┌──────────┐┌──────────┐ │
│  ───────   │  │stat card ││stat card ││stat card ││stat card │ │
│  Dashboard │  └──────────┘└──────────┘└──────────┘└──────────┘ │
│  ───────   │  ┌──────────────────────────────────────────────┐ │
│  CONTENUTI │  │ Card                                         │ │
│  Slide     │  └──────────────────────────────────────────────┘ │
│  Canali    ├───────────────────────────────────────────────────┤
│  Media     │ FOOTER (bianco) — LookAtMe-DS © 2026              │
│  ...  (‹)  │                                                   │
└────────────┴───────────────────────────────────────────────────┘
```

### Sidebar

- Larghezza 14rem; ridotta a 6.5rem (solo icone, etichetta piccola sotto) con il bottone circolare `‹` in fondo; su mobile (< 768px) parte ridotta e può essere nascosta del tutto. Stato salvato in `localStorage`.
- Sfondo: `linear-gradient(180deg, #4e73df 10%, #224abe 100%)`.
- **Brand**: altezza 4.375rem, icona + "LOOKATME-DS" in maiuscolo, peso 800, `tracking-[.05rem]`.
- **Divisori**: linea `border-white/15`, margine `0 1rem 1rem`.
- **Intestazioni di sezione**: `text-[.65rem]`, peso 800, uppercase, `text-white/40`, padding orizzontale 1rem.
- **Link**: padding `1rem`, testo `text-white/80` 0.85rem, icona `text-white/30` larghezza fissa; hover → testo e icona bianchi; attivo → testo bianco, peso 700, icona bianca.
- Le voci con sottomenu si aprono con un pannello bianco (`bg-white rounded py-2`) con voci `text-gray-900` e intestazione uppercase grigia.

Voci di menu:

```
Dashboard
─────────────
GESTIONE
  Schermi
  Programmazione
─────────────
CONTENUTI
  Canali
  Slide
  Tag
  Media
  Importazioni
─────────────
AMMINISTRAZIONE   (solo admin)
  Utenti
  Impostazioni
  Registro attività
```

### Topbar

- Bianca, altezza 4.375rem, `shadow-card`, margine inferiore 1.5rem.
- A sinistra: bottone hamburger (solo mobile) e ricerca globale arrotondata con bottone `primary` (⏭ Fase 2 per la ricerca).
- A destra: campanella notifiche (es. "Schermo X offline da 10 minuti", importazione completata) con badge `danger`; le notifiche arrivano via WebSocket e valgono per la sessione del browser (non vengono salvate), divisore verticale, nome utente (`text-gray-600 small`) e avatar tondo 2rem (iniziali su sfondo `primary`). Menu utente: Profilo, Impostazioni (admin), Registro attività (admin), divisore, Esci (apre una modale di conferma, come nel tema).

### Footer

Bianco, testo centrato `text-xs`/small `gray-600`: "LookAtMe-DS © 2026".

### Bottone "torna su"

Quadrato 2.75rem fisso in basso a destra, `bg-gray-800/50`, visibile dopo 100px di scroll.

## Componenti del design system (`client/src/ui/`)

| Componente                                          | Specifica                                                                                                                                                                                                                                                        |
| --------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `Card`                                              | `bg-white border border-border rounded shadow-card mb-6`; `CardHeader` con `bg-gray-100 border-b py-3 px-5` e titolo `text-primary font-bold` (h6); slot azioni a destra (es. dropdown con `⋮`). `CardBody` padding 1.25rem.                                     |
| `StatCard`                                          | Card con bordo sinistro spesso 0.25rem colorato (`border-l-4 border-l-primary`/`success`/`info`/`warning`), etichetta `text-xs font-bold uppercase` nel colore, valore `text-xl font-bold text-gray-800`, icona grande `text-gray-300` a destra.                 |
| `Button`                                            | Varianti: `primary`, `secondary`, `success`, `info`, `warning`, `danger`, `light`, `link`; misure `sm`, `md`, `lg`; forme `circle` e `pill`. Variante **icon-split**: icona in un riquadro più scuro (`bg-black/15`) a sinistra e testo a destra, come nel tema. |
| `Input`, `Select`, `Textarea`, `Checkbox`, `Switch` | bordo `gray-400`, focus con anello `primary/25` e bordo `#bac8f3`; etichetta sopra; messaggio di errore `text-danger text-sm`.                                                                                                                                   |
| `Table`                                             | Bordata, intestazioni `text-gray-800 font-bold`, righe con hover leggero. Lavora con i dati lato server tramite `DataList` (sotto).                                                                                                                              |
| `DataList`                                          | Il contenitore standard di **ogni** lista (tabella o griglia di card), vedi [Liste](#liste).                                                                                                                                                                     |
| `BulkActionBar`                                     | Barra che compare con elementi selezionati: conteggio, "Seleziona tutti i N risultati", azioni, "Annulla selezione".                                                                                                                                             |
| `TagInput`                                          | Campo con autocompletamento dei tag, creazione al volo, badge rimovibili.                                                                                                                                                                                        |
| `TagBadge`                                          | Badge con il colore del tag; cliccabile per filtrare.                                                                                                                                                                                                            |
| `Dropzone`                                          | Area di trascinamento file con elenco, anteprime e barre di avanzamento per file.                                                                                                                                                                                |
| `Badge`                                             | Pill colorata (es. stato schermo, tipo di slide).                                                                                                                                                                                                                |
| `Alert`                                             | Sfondo chiaro del colore + bordo + testo scuro.                                                                                                                                                                                                                  |
| `Modal`                                             | Overlay scuro, finestra bianca arrotondata, header con titolo e ×, footer con bottoni a destra.                                                                                                                                                                  |
| `Dropdown`                                          | Menu bianco con ombra, intestazioni uppercase piccole grigie, divisori.                                                                                                                                                                                          |
| `Toast`                                             | Notifiche in basso a destra per esiti delle operazioni.                                                                                                                                                                                                          |
| `Progress`                                          | Barra sottile colorata (spazio occupato, upload).                                                                                                                                                                                                                |
| `EmptyState`                                        | Icona grande grigia, testo e bottone principale.                                                                                                                                                                                                                 |
| `ConfirmDialog`                                     | Per le eliminazioni, con elenco degli utilizzi se l'entità è in uso.                                                                                                                                                                                             |
| `PageHeading`                                       | Titolo h3 a sinistra + azioni a destra (es. bottone "Nuovo canale").                                                                                                                                                                                             |

## Liste

**Tutte** le liste della dashboard (slide, tag, media, importazioni, canali, schermi, programmazioni, utenti, registro attività) usano `DataList` e sono paginate, cercabili, filtrabili e ordinabili **lato server** (parametri in [03](03-api-server.md#liste-paginazione-ricerca-filtri-ordinamento)). Unica eccezione: gli elementi di un canale, che si riordinano trascinando (vedi [07](07-canali.md#elementi-del-canale)).

```
┌ Card ─────────────────────────────────────────────────────────────────┐
│ [🔍 Cerca…        ] [Tipo ▾] [Tag ▾] [Altri filtri ▾]  ▦/☰   [+ Nuova] │
│ Filtri attivi: (Tag: Listino ×) (Tipo: Immagine ×)   Azzera filtri      │
├───────────────────────────────────────────────────────────────────────┤
│ ☑ 24 selezionate · Seleziona tutti i 132 risultati   [Azioni ▾]  ×    │
├───────────────────────────────────────────────────────────────────────┤
│ ☐ │ Nome ▲          │ Tipo     │ Tag           │ Aggiornata ▼ │  ⋮     │
│ ☐ │ Listino — p. 1  │ Immagine │ (Listino)     │ 15/11 14:30  │  ⋮     │
│ … │                                                                    │
├───────────────────────────────────────────────────────────────────────┤
│ Mostra [25 ▾] per pagina     1–25 di 132      « ‹ 1 2 3 4 5 6 › »     │
└───────────────────────────────────────────────────────────────────────┘
```

- **Ricerca**: un campo con ritardo di 300 ms.
- **Filtri**: menu a tendina per i filtri principali, "Altri filtri" per quelli secondari (date, autore…); i filtri attivi appaiono come chip rimovibili; "Azzera filtri".
- **Ordinamento**: click sull'intestazione della colonna (asc → desc → predefinito); nelle viste a griglia un menu "Ordina per".
- **Paginazione**: 10/25/50/100 per pagina (scelta ricordata per lista in `localStorage`), navigazione con prima/precedente/numeri/successiva/ultima, "1–25 di 132".
- **Stato nell'URL**: ricerca, filtri, ordinamento e pagina sono nella query string (`/admin/slides?tags=3&sort=updatedAt&order=desc&page=2`), così una vista filtrata si può condividere, salvare nei preferiti, e il tasto Indietro funziona.
- **Selezione e azioni bulk** dove previste (slide, tag, media, canali, schermi, programmazioni): casella per riga, Shift+click per intervalli, casella di intestazione per la pagina, poi "Seleziona tutti i N risultati" (selezione per filtro). Le azioni disponibili per ogni lista sono in [03](03-api-server.md).
- Stati: skeleton durante il caricamento (mantenendo i dati precedenti mentre si cambia pagina), stato vuoto ("Nessuna slide" con bottone di creazione) distinto da "Nessun risultato per questi filtri" (con "Azzera filtri").

## Pagine

### Login, Configurazione iniziale, Cambio password obbligatorio

Come la pagina login del tema: sfondo `bg-gradient-primary` a tutta pagina, card centrata con ombra grande; colonna sinistra con immagine/illustrazione (nascosta su mobile), colonna destra con titolo "Bentornato!" (`text-gray-900 h4`), input arrotondati a pillola (`rounded-full`, padding generoso, `text-sm`), checkbox "Ricordami", bottone `primary` pill a tutta larghezza.

### Dashboard

- 4 `StatCard`: Schermi online (x/y, success), Canali (primary), Slide (info), Spazio media (warning, con barra).
- Card "Stato schermi": tabella con nome, posizione, stato (pallino verde/rosso), canale in onda, slide corrente, ultimo contatto; aggiornata in tempo reale via WebSocket.
- Card "Prossimi cambi di programmazione" (prossime 24 ore).
- Card "Ultime modifiche" (dal registro attività, solo admin).

### Schermi

- **Elenco**: tabella o griglia di card con anteprima live in miniatura (iframe del player in scala), stato, canale corrente; azioni: modifica, apri player, copia URL, identifica, ricarica.
- **Dettaglio/modifica**: form (nome, slug, posizione, risoluzione, orientamento, canale predefinito); card "URL pubblico" con copia e QR code; anteprima live; card "Programmazione" con mini calendario; card "Diagnostica" (user agent, risoluzione reale, versione player, ultimi errori).

### Programmazione

- Vista calendario settimanale per uno schermo selezionato (colonne giorni, righe ore), blocchi colorati per canale; vince visivamente la priorità più alta; click su uno spazio vuoto crea una regola.
- Elenco regole con form: canale, giorni (toggle L M M G V S D), ora inizio/fine, date inizio/fine, priorità, attiva.

### Canali

- **Elenco**: tabella con nome, layout (badge), numero di slide, schermi che lo usano.
- **Modifica**: due colonne. A sinistra la lista delle slide con thumbnail, trascinabili per ordinarle (dnd-kit), con campo durata per riga, attiva/disattiva, finestra di validità; sopra la lista il campo "Durata" con **"Applica a tutte"** / "Applica alle selezionate" e la ricerca; sotto, durata totale del giro (vedi [07](07-canali.md#durate)). Bottone "Aggiungi slide" che apre una modale con la libreria (con gli stessi filtri, tag compresi, e selezione multipla: "Aggiungi tutte le slide con il tag X"). A destra la card "Visualizzazione" (layout e opzioni) e l'**anteprima** live che usa il renderer del player.

### Slide

- **Libreria**: vista griglia (thumbnail) o tabella, pannello laterale dei tag con conteggi, filtri per tipo, tag (any/all), "senza tag", importazione, canale, "non usate"; azioni bulk (vedi [08](08-slide.md#azioni-bulk)). Bottoni **"Nuova slide"** (scelta del tipo) e **"Importa"** (PDF o immagini in blocco, vedi [13](13-importazioni.md)).
- **Modifica**: form specifico per tipo (vedi [08](08-slide.md)) con campo tag + anteprima. Per le composizioni si apre l'editor a pagina intera (vedi [09](09-editor-composizione.md)).

### Tag

Lista con nome, colore, numero di slide (click = libreria filtrata); rinomina e colore in linea, unisci, elimina, azioni bulk.

### Importazioni

Storico delle importazioni con stato e avanzamento in tempo reale; dettaglio con errori e slide create (vedi [13](13-importazioni.md#interfaccia)).

### Media

- Griglia di thumbnail, area di trascinamento per l'upload multiplo con barra di avanzamento per file; dettaglio con metadati, rinomina, "usato in", eliminazione; eliminazione in blocco dei media non usati.

### Utenti, Impostazioni, Registro attività, Profilo

Pagine a tabella/form standard con i componenti sopra.

## Comportamenti generali

- Ogni pagina con dati mostra skeleton di caricamento, stato vuoto ed errore.
- Le modifiche non salvate nei form mostrano un avviso prima di lasciare la pagina.
- Responsive: utilizzabile da tablet; su telefono le pagine principali funzionano, l'editor di composizione no (messaggio dedicato).
- Accessibilità: navigazione da tastiera, focus visibile, `aria-label` sui bottoni con sola icona, contrasto AA sui testi.
- ⏭ Fase 2: tema scuro.
