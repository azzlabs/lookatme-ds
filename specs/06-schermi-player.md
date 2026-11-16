# 06 — Schermi e player

## Schermo

Uno schermo rappresenta un dispositivo fisico. Proprietà principali (vedi [02](02-modello-dati.md#screens)):

- **nome, slug, posizione**: per riconoscerlo in dashboard;
- **risoluzione di riferimento** (es. 1920×1080) e **orientamento**: il player ruota il contenuto via CSS se il dispositivo non si può ruotare dal sistema operativo;
- **canale predefinito**: in onda quando nessuna programmazione è attiva;
- **chiave pubblica**: compone l'URL `PUBLIC_URL/play/<public_key>`.

### Stato

- **Online**: WebSocket collegato e che risponde ai ping del server (ogni 30 s).
- **Offline**: altrimenti. Dopo 10 minuti offline viene generata una notifica in dashboard.

## Pagina pubblica (player)

URL: `/play/<public_key>`. È un bundle separato (`play.html`) che non contiene codice della dashboard.

### Avvio

1. Mostra uno splash minimale (logo + "Caricamento…") su sfondo nero.
2. Scarica il manifest. Se la chiave non esiste mostra "Schermo non configurato" con l'URL della dashboard.
3. Precarica i media della prima slide (e delle prime due successive).
4. Avvia la riproduzione del canale attivo.
5. Apre il WebSocket e invia `hello`; con il `welcome` ricevuto calcola lo scarto dell'orologio e riceve i dati dei widget.

### Fullscreen e kiosk

- Bottone "Schermo intero" visibile al primo avvio e quando si muove il mouse; nascosto dopo 3 s di inattività. Il browser richiede un gesto dell'utente per entrare in fullscreen.
- Cursore nascosto dopo 3 s di inattività.
- **Screen Wake Lock API** per impedire lo standby, dove supportata.
- Documentazione per la modalità kiosk in [docs/kiosk.md](../docs/kiosk.md): Chrome/Chromium `--kiosk --autoplay-policy=no-user-gesture-required`, Raspberry Pi, Windows, Android (Fully Kiosk Browser).
- I video partono muti per rispettare le policy di autoplay; l'audio si può abilitare per singola slide se il dispositivo lo permette (in kiosk sì).

### Area di rendering

- Il player crea una tela con la **risoluzione di riferimento** dello schermo e la scala per riempire la finestra mantenendo le proporzioni (`transform: scale()`), con bande nere se le proporzioni non coincidono. Così una composizione disegnata a 1920×1080 appare identica su qualsiasi dispositivo 16:9.
- L'orientamento applica una rotazione di 90°/180°/270° alla tela.

### Comunicazione con il server

Il player comunica in tempo reale **solo via WebSocket** e non fa mai polling (protocollo in [03](03-api-server.md#websocket-del-player--apiwsplayerkeypublic_key)):

| Cosa                                    | Come                                                                                                               |
| --------------------------------------- | ------------------------------------------------------------------------------------------------------------------ |
| Sapere che i contenuti sono cambiati    | messaggio `manifest:updated`                                                                                       |
| Scaricare il manifest                   | REST `GET /api/player/:key/manifest`, solo all'avvio e dopo `manifest:updated` o un `welcome` con versione diversa |
| Scaricare i media                       | HTTP normale dagli URL nel manifest                                                                                |
| Presenza / online                       | ping-pong di protocollo WebSocket                                                                                  |
| Slide e canale in onda                  | messaggio `status` a ogni cambio                                                                                   |
| Dati dei widget (meteo, RSS, WordPress) | messaggi `widget:data` inviati dal server                                                                          |
| Comandi remoti                          | messaggio `command`                                                                                                |

### Aggiornamenti

- Su `manifest:updated` il player scarica il nuovo manifest e precarica i nuovi media; il cambio avviene **al termine della slide corrente** (o subito se il canale attivo è cambiato a causa della programmazione).
- Se la connessione cade, il player continua a riprodurre l'ultimo manifest e si riconnette con backoff esponenziale (1 s → max 60 s, con variazione casuale per non far riconnettere tutti gli schermi nello stesso istante). Alla riconnessione `hello`/`welcome` confrontano la versione del manifest e gli eventuali aggiornamenti persi vengono recuperati.

### Orologio

Il player usa l'ora del server, non quella del dispositivo: dal `welcome` (e da `time:sync` ogni 6 ore) calcola lo scarto `serverTime − ora locale` (compensando metà del tempo di andata e ritorno) e lo applica a tutti i calcoli di programmazione, orologi e conti alla rovescia. Così uno schermo con l'orologio sbagliato cambia comunque canale all'orario giusto.

### Comandi remoti

| Comando         | Effetto                                                                   |
| --------------- | ------------------------------------------------------------------------- |
| `reload`        | `location.reload()`                                                       |
| `identify`      | overlay per 10 s con nome dello schermo, posizione e una cornice colorata |
| `next` / `prev` | passa alla slide successiva/precedente (solo slideshow)                   |

### Resilienza

- Se un media non si carica o un iframe va in errore, la slide viene saltata e l'errore inviato al server; se tutte le slide falliscono si mostra uno sfondo neutro con orologio.
- Senza canale attivo: schermata "Nessun contenuto programmato" discreta (nome schermo + orologio).
- Ricarica completa automatica ogni 24 ore alle 04:00 ora locale, per liberare memoria (configurabile).
- **Lo stato** (slide in onda) inviato prima che il WebSocket sia pronto non va perso: il player lo reinvia dopo ogni `welcome`.

### Offline

- **Sempre** (anche in HTTP): l'ultimo manifest e gli ultimi dati dei widget sono salvati in `localStorage` per schermo; se all'avvio il server non risponde il player riparte da lì. Alla riconnessione il `welcome` porta la versione del manifest e il player si aggiorna.
- **Service Worker** (`/player-sw.js`, scope `/play/`: non tocca la dashboard), attivo solo in contesti sicuri (HTTPS o `localhost`):
  - pagina del player: rete con timeout di 5 s, poi la copia in cache (si riapre anche dopo un riavvio senza rete);
  - `/assets/*`: cache, poi rete; a ogni nuova versione della pagina si eliminano gli script non più usati;
  - `/media/*` e `/thumbs/*`: file interi in cache, poi rete; le richieste `Range` dei video si servono tagliando la copia locale;
  - manifest: rete, poi l'ultima copia.
  - Dopo ogni manifest il player comunica al Service Worker i media ancora usati (`keep-media`): gli altri vengono eliminati dalla cache.
- Il precaricamento dei media di tutti i canali del manifest passa dal Service Worker e li mette quindi in cache; quando il Service Worker prende il controllo per la prima volta il precaricamento viene ripetuto.

## Manifest

Documento JSON autosufficiente: il player non fa altre chiamate per sapere cosa mostrare.

```jsonc
{
  "version": "a1b2c3", // hash del contenuto, usato come ETag
  "generatedAt": 1763200000000,
  "timezone": "Europe/Rome", // fuso orario globale (settings.timezone)
  "screen": {
    "id": 3,
    "name": "Reception",
    "location": "Piano terra",
    "width": 1920,
    "height": 1080,
    "orientation": "landscape",
  },
  "defaultChannelId": 1,
  "schedules": [
    {
      "id": 7,
      "channelId": 2,
      "priority": 10,
      "daysOfWeek": 31,
      "startTime": "08:00",
      "endTime": "13:00",
      "startDate": null,
      "endDate": null,
    },
  ],
  "channels": {
    "1": {
      "id": 1,
      "name": "Generale",
      "layout": "slideshow",
      "layoutOptions": { "transition": "fade", "transitionMs": 800, "order": "sequential" },
      "background": "#000000",
      "items": [
        { "itemId": 11, "slideId": 5, "durationMs": 10000, "validFrom": null, "validTo": null },
      ],
    },
    "2": { "...": "..." },
  },
  "slides": {
    "5": { "id": 5, "type": "image", "config": { "mediaId": 9, "fit": "cover" } },
  },
  "media": {
    "9": { "id": 9, "kind": "image", "url": "/media/0f3c….webp", "width": 1920, "height": 1080 },
  },
  "dataSources": {
    // sorgenti dati usate dai widget; i dati arrivano via WebSocket (widget:data)
    "wordpress:5e1a…": {
      "source": "wordpress",
      "params": { "site": "https://example.com", "count": 5 },
    },
  },
}
```

- Contiene **tutti** i canali che lo schermo può mostrare (predefinito + quelli delle programmazioni), con slide e media già risolti, incluse le slide annidate nelle composizioni.
- La scelta del canale attivo la fa il player (vedi [11](11-programmazione.md)); il server espone lo stesso algoritmo in `shared/` per calendario e dashboard.
- Gli elementi con `validTo` passato non vengono inclusi; quelli con `validFrom` futuro sì, e il player li attiva all'orario giusto.
