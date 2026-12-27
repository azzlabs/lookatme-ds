# 06 — Screens and player

## Screen

A screen represents a physical device. Main properties (see [02](02-data-model.md#screens)):

- **name, slug, location**: to recognize it in the dashboard;
- **reference resolution** (e.g. 1920×1080) and **orientation**: the player rotates the content via CSS if the device cannot be rotated from the operating system;
- **default channel**: on air when no schedule is active;
- **public key**: forms the URL `PUBLIC_URL/play/<public_key>`.

### Status

- **Online**: WebSocket connected and answering the server's pings (every 30 s).
- **Offline**: otherwise. After 10 minutes offline a notification is raised in the dashboard.

## Public page (player)

URL: `/play/<public_key>`. It is a separate bundle (`play.html`) that contains no dashboard code.

### Startup

1. Shows a minimal splash (logo + "Loading…") on a black background.
2. Downloads the manifest. If the key does not exist it shows "Screen not configured" with the dashboard URL.
3. Preloads the media of the first slide (and of the next two).
4. Starts playing the active channel.
5. Opens the WebSocket and sends `hello`; with the `welcome` it receives it computes the clock offset and gets the widget data.

### Fullscreen and kiosk

- "Full screen" button visible at first start and when the mouse moves; hidden after 3 s of inactivity. The browser requires a user gesture to enter fullscreen.
- Cursor hidden after 3 s of inactivity.
- **Screen Wake Lock API** to prevent standby, where supported.
- Kiosk mode documentation in [docs/kiosk.md](../docs/kiosk.md): Chrome/Chromium `--kiosk --autoplay-policy=no-user-gesture-required`, Raspberry Pi, Windows, Android (Fully Kiosk Browser).
- Videos start muted to comply with autoplay policies; audio can be enabled per slide if the device allows it (in kiosk mode it does).

### Rendering area

- The player creates a canvas at the screen's **reference resolution** and scales it to fill the window while keeping the aspect ratio (`transform: scale()`), with black bars if the aspect ratios don't match. This way a composition designed at 1920×1080 looks identical on any 16:9 device.
- The orientation applies a 90°/180°/270° rotation to the canvas.

### Communication with the server

The player communicates in real time **only via WebSocket** and never polls (protocol in [03](03-server-api.md#player-websocket--apiwsplayerkeypublic_key)):

| What                                  | How                                                                                                                        |
| ------------------------------------- | -------------------------------------------------------------------------------------------------------------------------- |
| Knowing that content has changed      | `manifest:updated` message                                                                                                 |
| Downloading the manifest              | REST `GET /api/player/:key/manifest`, only at startup and after `manifest:updated` or a `welcome` with a different version |
| Downloading media                     | plain HTTP from the URLs in the manifest                                                                                   |
| Presence / online                     | WebSocket protocol ping-pong                                                                                               |
| Slide and channel on air              | `status` message on every change                                                                                           |
| Widget data (weather, RSS, WordPress) | `widget:data` messages sent by the server                                                                                  |
| Remote commands                       | `command` message                                                                                                          |

### Updates

- On `manifest:updated` the player downloads the new manifest and preloads the new media; the switch happens **at the end of the current slide** (or immediately if the active channel changed because of the schedule).
- If the connection drops, the player keeps playing the last manifest and reconnects with exponential backoff (1 s → max 60 s, with jitter so that all screens don't reconnect at the same instant). On reconnection `hello`/`welcome` compare the manifest version and any missed updates are recovered.

### Clock

The player uses the server's time, not the device's: from the `welcome` (and from `time:sync` every 6 hours) it computes the offset `serverTime − local time` (compensating for half of the round-trip time) and applies it to all schedule, clock and countdown calculations. This way a screen with a wrong clock still switches channel at the right time.

### Remote commands

| Command         | Effect                                                                |
| --------------- | --------------------------------------------------------------------- |
| `reload`        | `location.reload()`                                                   |
| `identify`      | overlay for 10 s with the screen's name, location and a colored frame |
| `next` / `prev` | goes to the next/previous slide (slideshow only)                      |

### Resilience

- If a media item fails to load or an iframe errors, the slide is skipped and the error sent to the server; if all slides fail a neutral background with a clock is shown.
- With no active channel: a discreet "No content scheduled" page (screen name + clock).
- Automatic full reload every 24 hours at 04:00 local time, to free memory (configurable).
- **The status** (slide on air) sent before the WebSocket is ready is not lost: the player resends it after every `welcome`.

### Offline

- **Always** (even over HTTP): the last manifest and the latest widget data are saved in `localStorage` per screen; if the server doesn't answer at startup the player starts again from there. On reconnection the `welcome` carries the manifest version and the player updates.
- **Service Worker** (`/player-sw.js`, scope `/play/`: it doesn't touch the dashboard), active only in secure contexts (HTTPS or `localhost`):
  - player page: network with a 5 s timeout, then the cached copy (it reopens even after a restart without network);
  - `/assets/*`: cache, then network; on every new page version scripts no longer in use are deleted;
  - `/media/*` and `/thumbs/*`: whole files cached, then network; video `Range` requests are served by slicing the local copy;
  - manifest: network, then the last copy.
  - After every manifest the player tells the Service Worker which media are still in use (`keep-media`): the others are deleted from the cache.
- Preloading of the media of all channels in the manifest goes through the Service Worker and therefore caches them; when the Service Worker takes control for the first time the preload is repeated.

## Manifest

A self-contained JSON document: the player makes no other calls to know what to show.

```jsonc
{
  "version": "a1b2c3", // content hash, used as ETag
  "generatedAt": 1763200000000,
  "timezone": "Europe/Rome", // global time zone (settings.timezone)
  "language": "en", // screen language (settings.screen_language): widget texts, dates, messages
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
    // data sources used by the widgets; the data arrives via WebSocket (widget:data)
    "wordpress:5e1a…": {
      "source": "wordpress",
      "params": { "site": "https://example.com", "count": 5 },
    },
  },
}
```

- It contains **all** the channels the screen can show (default + those of the schedules), with slides and media already resolved, including the slides nested in compositions.
- The player chooses the active channel (see [11](11-scheduling.md)); the server exposes the same algorithm in `shared/` for the calendar and the dashboard.
- Items with a past `validTo` are not included; those with a future `validFrom` are, and the player activates them at the right time.
