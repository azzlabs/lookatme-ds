# Screens in kiosk mode

Each screen shows a full-screen web page: `https://<server>/play/<key>`. The address (and a QR
code) is in the dashboard, under **Screens → screen detail**. All you need is a device with a
modern browser (Chromium/Chrome, Edge, Firefox, Safari) connected to the screen.

## What the device needs

- **Automatic start** of the browser in full screen on the player's address.
- **Autoplay** of videos with audio: browsers block it without a click; in that case the player
  falls back to muted. With Chromium it is unlocked with
  `--autoplay-policy=no-user-gesture-required`.
- **No private/incognito browsing**: the player saves on the device the last manifest, the widget
  data and (over HTTPS) the page and media, to work without a network.
- **No screensaver or monitor power-off** (or schedule it with the opening hours).

The player needs no keyboard or mouse: it hides the cursor, reconnects by itself, reloads every
night at 4:00 and receives the "Reload", "Identify", "Next" and "Previous" commands from the
dashboard.

## Raspberry Pi (Raspberry Pi OS with desktop)

Raspberry Pi 4 or 5 recommended for Full HD video; a Pi 3 is fine for images and text.

1. Install Raspberry Pi OS (with desktop), configure network and time zone.
2. Disable screen blanking: `sudo raspi-config` → _Display Options_ →
   _Screen Blanking_ → _No_.
3. Automatic start of Chromium.

   With **Wayland/labwc** (recent Raspberry Pi OS Bookworm), in `~/.config/labwc/autostart`:

   ```sh
   chromium-browser --kiosk --noerrdialogs --disable-infobars \
     --autoplay-policy=no-user-gesture-required \
     --check-for-update-interval=31536000 \
     --disable-session-crashed-bubble \
     https://signage.example.com/play/KEY &
   ```

   With **X11/LXDE**, the same options in `~/.config/lxsession/LXDE-pi/autostart` prefixed with
   `@` (e.g. `@chromium-browser --kiosk …`), plus `@xset s off` and `@xset -dpms`.

4. Reboot: the player starts by itself.

## Linux (mini PC, thin client)

The same Chromium/Chrome command as on the Raspberry Pi, started on the user's automatic login
(e.g. a `.desktop` file in `~/.config/autostart/`). Disable suspend and screen lock in the power
settings.

## Windows

1. Create a dedicated local user with automatic login.
2. Shortcut in _Startup_ (`Win+R` → `shell:startup`) with target:

   ```text
   "C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe" --kiosk https://signage.example.com/play/KEY --edge-kiosk-type=fullscreen --no-first-run --autoplay-policy=no-user-gesture-required
   ```

   (or `chrome.exe --kiosk …` with the same options).

3. In _Settings → System → Power_ set "Never" for screen off and sleep.

For a stricter lockdown Windows offers "Assigned access" (single-app kiosk) with Edge.

## Android (TV boxes, tablets)

Use a kiosk browser such as **Fully Kiosk Browser**:

- _Start URL_: the player's address;
- _Autoplay videos_ on, _Keep screen on_ on;
- _Start on boot_ on; optionally _Kiosk mode_ to prevent exiting.

## Smart TVs and other devices

Many browsers built into TVs are outdated or limited (WebSocket, video, memory).
Prefer a cheap external device (Raspberry Pi, Android box, Chrome stick): it is more reliable
and gets updates.

## Checking from the dashboard

- The screen shows as **online** in the screen list and in the dashboard within a few seconds.
- **Identify** shows the name and location on the screen for 10 seconds: useful to check that
  you configured the right device.
- The screen detail shows the channel and slide on air, the resolution and the player version.

## Without a network

If the network drops the player carries on with the content it has: slides keep rotating, the
schedule switches channel at the right time (the clock is synchronized with the server), widgets
show the last data received. On reconnection it downloads the updates by itself.

After a **device restart without a network**:

- over HTTPS the Service Worker reopens the player with the saved page, content and media;
- over HTTP the player starts again with the saved content only if the browser still has the page
  cached; otherwise it waits for the network.
