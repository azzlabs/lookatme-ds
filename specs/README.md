# LookAtMe-DS — Specifications

This folder contains the functional and technical specifications of **LookAtMe-DS**, a digital signage application made of:

- **server**: Node.js + SQLite, exposes REST APIs and WebSockets and serves the media;
- **client**: React + Tailwind, contains the administration dashboard (SB Admin 2 style) and the public **player** that runs full screen on the devices.

## Index

| #   | Document                                               | Contents                                                      |
| --- | ------------------------------------------------------ | ------------------------------------------------------------- |
| 01  | [Architecture](01-architecture.md)                     | Stack, monorepo structure, main flows, deployment             |
| 02  | [Data model](02-data-model.md)                         | SQLite schema, relations, conventions                         |
| 03  | [Server API](03-server-api.md)                         | REST endpoints, WebSocket, uploads, proxy for widgets         |
| 04  | [Users and authentication](04-users-authentication.md) | Roles, permissions, sessions, first run                       |
| 05  | [Dashboard UI](05-dashboard-ui.md)                     | SB Admin 2 design system in Tailwind, layout, pages           |
| 06  | [Screens and player](06-screens-player.md)             | Screens, full-screen public page, manifest, realtime, offline |
| 07  | [Channels](07-channels.md)                             | Slide collections and display modes (slideshow, scroll, grid) |
| 08  | [Slides](08-slides.md)                                 | Slide types: image, video, widget, frame, composition         |
| 09  | [Composition editor](09-composition-editor.md)         | Visual editor for building layered slides                     |
| 10  | [Widgets](10-widgets.md)                               | Widget system and the first widgets to build                  |
| 11  | [Scheduling](11-scheduling.md)                         | Automatic channel switching on screens                        |
| 12  | [Roadmap](12-roadmap.md)                               | Development milestones                                        |
| 13  | [Imports](13-imports.md)                               | PDF → image slides, bulk image upload, automatic tags         |
| 14  | [Counters](14-counters.md)                             | "Call number": operator page, widget, shared history          |

## Glossary

| Term            | Meaning                                                                                                          |
| --------------- | ---------------------------------------------------------------------------------------------------------------- |
| **Screen**      | A physical device (TV, monitor, totem) that opens the player's public page.                                      |
| **Channel**     | An ordered collection of slides plus the metadata that says _how_ to show them (slideshow, scroll, grid).        |
| **Slide**       | The unit of content: image, video, widget, frame (iframe) or a composition of several elements.                  |
| **Composition** | A slide made of several **layers** positioned on a canvas (e.g. background + transparent iframe + clock widget). |
| **Layer**       | An element positioned inside a composition.                                                                      |
| **Schedule**    | A rule that, within a given time window, assigns a channel to a screen.                                          |
| **Media**       | An uploaded file (image or video) in the library.                                                                |
| **Tag**         | A free-form label assigned to slides, to filter them and select them as a group.                                 |
| **Import**      | Automatic creation of many slides from a PDF (one per page) or from a group of images, with a common tag.        |
| **Bulk action** | An operation applied in one go to several selected items (e.g. add a tag, insert into a channel, delete).        |
| **Manifest**    | The JSON document the player downloads: it contains everything needed to play a screen's content.                |
| **Player**      | The application that runs full screen on the device and plays the manifest.                                      |

## Conventions

- Specifications, code, identifiers, table and field names, logs in English. The user interface is translated (see decision 6).
- Decisions still open are marked with **❓ To be decided**.
- Features deferred to later phases are marked with **⏭ Phase 2**.

## Decisions taken

| #   | Topic         | Decision                                                                                                                                                                                                                                                                                                                                            |
| --- | ------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | Language      | **TypeScript** on server, client and `shared/`.                                                                                                                                                                                                                                                                                                     |
| 2   | Shared code   | **`shared/`** workspace for zod schemas, types and pure logic (e.g. the scheduling algorithm). It is a library, not a third application module.                                                                                                                                                                                                     |
| 3   | Icons         | **Lucide** (`lucide-react`).                                                                                                                                                                                                                                                                                                                        |
| 4   | Screen access | **URL with a secret key** (`/play/<public_key>`), regenerable by an admin. No code-based pairing.                                                                                                                                                                                                                                                   |
| 5   | Time zone     | **Single and global**, in the settings (`settings.timezone`); applies to all screens.                                                                                                                                                                                                                                                               |
| 6   | UI language   | **English** (default and fallback) and **Italian**. Each user chooses their language in the profile; players and operator pages use the global "screen language" setting. One JSON dictionary per language in `shared/src/i18n/locales/`, used by server and client. Logs are always in English. See [01](01-architecture.md#internationalization). |

## Open decisions

None at the moment.
