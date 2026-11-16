# Installazione

Questa guida spiega come mettere in funzione LookAtMe-DS su un server e tenerlo aggiornato.
Per preparare i dispositivi degli schermi vedi [kiosk.md](kiosk.md).

LookAtMe-DS è un unico processo Node.js che serve tutto: API, WebSocket, media, dashboard e
player. I dati (database SQLite, media, miniature, importazioni, backup) stanno in una sola
cartella, `DATA_DIR`.

## Requisiti

- **Con Docker** (consigliato): Docker con il plugin Compose. Nient'altro.
- **Senza Docker**: Node.js 24 o superiore. Facoltativo `ffmpeg` (durata e miniature dei video)
  e `tar` (backup, già presente su Linux e macOS).
- Una macchina sempre accesa raggiungibile dagli schermi: un piccolo server, una VM o un mini PC.
  Per qualche decina di schermi bastano 1 CPU e 1 GB di RAM; lo spazio dipende dai video.

## Avvio con Docker

```sh
git clone <repository> lookatme-ds && cd lookatme-ds
cp .env.example .env
openssl rand -hex 32        # copia il risultato in SESSION_SECRET dentro .env
docker compose up -d --build
```

Apri `http://<indirizzo-del-server>:3000/`: al primo accesso si crea l'amministratore e si
sceglie il fuso orario.

In `.env` imposta anche `PUBLIC_URL` con l'indirizzo con cui gli schermi raggiungono il server
(es. `http://192.168.1.10:3000`): serve per i link e i QR code degli schermi.

Tutte le variabili sono nel blocco `environment` di `docker-compose.yml`, con un commento
ciascuna; i valori si cambiano in `.env`. Dopo una modifica: `docker compose up -d`.

### HTTPS (consigliato)

Con un dominio che punta al server e le porte 80 e 443 libere, il profilo `https` avvia anche
Caddy, che ottiene e rinnova da solo il certificato:

```sh
# in .env
DOMAIN=signage.example.com
PUBLIC_URL=https://signage.example.com
TRUST_PROXY=true
BIND_ADDRESS=127.0.0.1      # la porta 3000 resta raggiungibile solo da Caddy

docker compose --profile https up -d --build
```

Perché conviene:

- il player funziona **completamente offline** solo in HTTPS (o su `localhost`): il browser
  attiva il Service Worker, che conserva pagina e media anche dopo un riavvio senza rete;
- i cookie di sessione sono marcati `Secure`.

In una rete locale senza dominio si può restare in HTTP: tutto funziona, ma dopo un riavvio del
dispositivo senza rete il player riparte solo se il browser ha ancora la pagina in cache
(contenuti e dati dei widget restano comunque salvati sul dispositivo).

Se davanti al server c'è già un altro reverse proxy (nginx, Traefik…), imposta
`TRUST_PROXY=true`, inoltra anche i WebSocket (`/api/ws/…`) e alza il limite delle richieste
(`MAX_UPLOAD_MB`, default 500 MB).

## Avvio senza Docker

```sh
npm ci
npm run build
cp server/.env.example server/.env    # imposta SESSION_SECRET, PUBLIC_URL, DATA_DIR
NODE_ENV=production npm start
```

Esempio di servizio systemd (`/etc/systemd/system/lookatme.service`):

```ini
[Unit]
Description=LookAtMe-DS
After=network-online.target

[Service]
WorkingDirectory=/opt/lookatme-ds
Environment=NODE_ENV=production
ExecStart=/usr/bin/npm start
Restart=always
User=lookatme

[Install]
WantedBy=multi-user.target
```

## Aggiornamento

```sh
git pull
docker compose up -d --build      # oppure: npm ci && npm run build e riavvio del servizio
```

Le migrazioni del database partono da sole all'avvio. I player si ricaricano da soli ogni
notte alle 4:00; per aggiornarli subito usa "Ricarica" sugli schermi dalla dashboard.

## Backup e ripristino

Un backup è un archivio `.tar.gz` con una copia consistente del database (fatta anche a server
acceso) più media e miniature.

**Automatico**: con `BACKUP_DAILY_AT=03:30` (default nel docker-compose) il server crea un
archivio ogni giorno in `DATA_DIR/backups` e tiene gli ultimi `BACKUP_KEEP` (default 7).
Gli archivi stanno sullo stesso disco dei dati: **copiali regolarmente altrove** (NAS, cloud).

**A mano**:

```sh
# Docker
docker compose exec app node dist/db/cli.js backup
docker compose cp app:/data/backups ./backups          # copia gli archivi fuori dal container

# Senza Docker
npm run backup -- --dest /percorso/backup --keep 30
```

**Ripristino** (a server fermo; il database attuale viene conservato come
`database.sqlite.before-restore-<data>`):

```sh
# Docker: l'archivio deve essere dentro il volume, es. /data/backups/
docker compose stop app
docker compose run --rm app node dist/db/cli.js restore /data/backups/lookatme-2026-11-16T03-30-00.tar.gz --yes
docker compose start app

# Senza Docker
npm run restore -- /percorso/lookatme-2026-11-16T03-30-00.tar.gz --yes
```

## Problemi comuni

| Sintomo                                       | Causa probabile e soluzione                                                                         |
| --------------------------------------------- | --------------------------------------------------------------------------------------------------- |
| Il login non resta attivo (si torna al login) | `COOKIE_SECURE=true` ma il sito è in HTTP: lascialo vuoto o `false`.                                |
| Gli schermi risultano sempre "offline"        | Il proxy non inoltra i WebSocket di `/api/ws/player`.                                               |
| I video non hanno durata né miniatura         | Manca `ffmpeg` (nell'immagine Docker c'è, salvo `WITH_FFMPEG=false`).                               |
| Meteo, RSS o WordPress "non disponibili"      | Il server non raggiunge internet; per un WordPress interno serve `OUTBOUND_ALLOW_PRIVATE=true`.     |
| Una pagina web resta bianca nella slide       | Il sito vieta di essere incluso: usa "Verifica" nell'editor della slide.                            |
| Il player non riparte offline dopo un riavvio | Serve HTTPS per il Service Worker (vedi sopra) e il browser non deve essere in navigazione privata. |
