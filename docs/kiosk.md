# Schermi in modalità kiosk

Ogni schermo mostra una pagina web a tutto schermo: `https://<server>/play/<chiave>`. L'indirizzo
(e un QR code) si trova nella dashboard, in **Schermi → dettaglio dello schermo**. Basta un
dispositivo con un browser moderno (Chromium/Chrome, Edge, Firefox, Safari) collegato allo schermo.

## Cosa serve sul dispositivo

- **Avvio automatico** del browser a tutto schermo sull'indirizzo del player.
- **Riproduzione automatica** dei video con l'audio: i browser la bloccano senza un clic; il
  player in quel caso riparte muto. Con Chromium si sblocca con
  `--autoplay-policy=no-user-gesture-required`.
- **Niente navigazione privata/incognito**: il player salva sul dispositivo l'ultimo manifest,
  i dati dei widget e (in HTTPS) pagina e media per funzionare senza rete.
- **Niente salvaschermo né spegnimento del monitor** (o programmalo con l'orario di apertura).

Il player non ha bisogno di tastiera o mouse: nasconde il cursore, si riconnette da solo, si
ricarica ogni notte alle 4:00 e riceve dalla dashboard i comandi "Ricarica", "Identifica",
"Avanti" e "Indietro".

## Raspberry Pi (Raspberry Pi OS con desktop)

Consigliati Raspberry Pi 4 o 5 per video Full HD; un Pi 3 va bene per immagini e testi.

1. Installa Raspberry Pi OS (con desktop), configura rete e fuso orario.
2. Disattiva lo spegnimento dello schermo: `sudo raspi-config` → _Display Options_ →
   _Screen Blanking_ → _No_.
3. Avvio automatico di Chromium.

   Con **Wayland/labwc** (Raspberry Pi OS Bookworm recente), in `~/.config/labwc/autostart`:

   ```sh
   chromium-browser --kiosk --noerrdialogs --disable-infobars \
     --autoplay-policy=no-user-gesture-required \
     --check-for-update-interval=31536000 \
     --disable-session-crashed-bubble \
     https://signage.example.com/play/CHIAVE &
   ```

   Con **X11/LXDE**, le stesse opzioni in `~/.config/lxsession/LXDE-pi/autostart` precedute da
   `@` (es. `@chromium-browser --kiosk …`), più `@xset s off` e `@xset -dpms`.

4. Riavvia: il player parte da solo.

## Linux (mini PC, thin client)

Stesso comando di Chromium/Chrome del Raspberry Pi, avviato all'accesso automatico dell'utente
(es. un file `.desktop` in `~/.config/autostart/`). Disattiva sospensione e blocco schermo dalle
impostazioni di energia.

## Windows

1. Crea un utente locale dedicato con accesso automatico.
2. Collegamento in _Esecuzione automatica_ (`Win+R` → `shell:startup`) con destinazione:

   ```text
   "C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe" --kiosk https://signage.example.com/play/CHIAVE --edge-kiosk-type=fullscreen --no-first-run --autoplay-policy=no-user-gesture-required
   ```

   (oppure `chrome.exe --kiosk …` con le stesse opzioni).

3. In _Impostazioni → Sistema → Alimentazione_ imposta "Mai" per spegnimento schermo e
   sospensione.

Per un blocco più rigido Windows offre "Accesso assegnato" (kiosk a singola app) con Edge.

## Android (box TV, tablet)

Usa un browser kiosk come **Fully Kiosk Browser**:

- _Start URL_: l'indirizzo del player;
- _Autoplay videos_ attivo, _Keep screen on_ attivo;
- _Start on boot_ attivo; eventualmente _Kiosk mode_ per impedire l'uscita.

## Smart TV e altri dispositivi

Molti browser integrati nei televisori sono datati o limitati (WebSocket, video, memoria).
Preferisci un dispositivo esterno economico (Raspberry Pi, box Android, chiavetta con Chrome):
è più affidabile e si aggiorna.

## Verifica dalla dashboard

- Lo schermo risulta **online** nell'elenco schermi e nella dashboard entro pochi secondi.
- **Identifica** mostra nome e posizione sullo schermo per 10 secondi: utile per controllare di
  aver configurato il dispositivo giusto.
- Il dettaglio dello schermo mostra canale e slide in onda, risoluzione e versione del player.

## Senza rete

Se la rete cade il player continua con i contenuti che ha: le slide restano in rotazione, la
programmazione cambia canale all'orario giusto (l'ora è sincronizzata con il server), i widget
mostrano gli ultimi dati ricevuti. Alla riconnessione scarica gli aggiornamenti da solo.

Dopo un **riavvio del dispositivo senza rete**:

- in HTTPS il Service Worker riapre il player con pagina, contenuti e media salvati;
- in HTTP il player riparte con i contenuti salvati solo se il browser ha ancora la pagina in
  cache; altrimenti attende la rete.
