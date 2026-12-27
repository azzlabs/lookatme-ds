# 04 — Users and authentication

## Roles

| Role       | Can                                                                                                                         |
| ---------- | --------------------------------------------------------------------------------------------------------------------------- |
| **viewer** | See the dashboard, screens, channels, slides, media, schedules and previews. Changes nothing.                               |
| **editor** | Everything a viewer does, plus create/edit/delete media, slides, channels, screens and schedules; send commands to screens. |
| **admin**  | Everything an editor does, plus manage users and settings, regenerate screen keys, read the activity log.                   |

Permissions are checked **on the server** (Fastify decorator/hook `requireRole('editor')`). The client hides or disables commands that are not allowed, but only for convenience.

> ⏭ Phase 2: permissions per screen or group (e.g. an editor manages only the screens of their own site).

## First run

1. If the `users` table is empty, `GET /api/setup` returns `needsSetup: true`.
2. The client shows the **Initial setup** page: language (the interface switches immediately; it becomes the admin's language and the screens' language), name, email, password, password confirmation, time zone (one for the whole installation, can be changed later in the settings).
3. `POST /api/setup` creates the admin user and the basic settings, then opens the session.
4. From then on `/api/setup` answers `409`.

Alternatively, for automated installations: the command `npm run user:create -- --email ... --role admin`.

## Login

- Email + password + "Remember me" form.
- Server-side session (`sessions` table), `lam_sid` cookie with the session id.
- Lifetime: 12 hours without "Remember me", 30 days with "Remember me". The expiry is renewed (sliding) if the user is active and less than half of the lifetime is left.
- Rate limit: at most 10 failed attempts per IP every 15 minutes and 5 per email every 15 minutes; then `429`.
- Every login, successful or failed, goes into the activity log.
- Generic error message ("Email o password non corretti" — "Incorrect email or password") so as not to reveal whether the email exists.

## Passwords

- argon2id hash with the parameters recommended by the library.
- Minimum length 10 characters, no other composition rules; passwords equal to the email are rejected.
- Password change: requires the current one; closes all other sessions of the user.
- Reset by an admin: generates a temporary password shown **only once** to the admin and sets `must_change_password`; at the next login the user must change it before doing anything else.

> ⏭ Phase 2: password recovery via email (requires SMTP configuration), TOTP 2FA.

## User management (admin only)

- List with name, email, role, status (active/inactive), last access.
- Creation: name, email, role, initial password (or generated).
- Editing: name, email, role, active/inactive.
- Deactivating a user closes all their sessions.
- Constraints: there must always be at least one active admin; an admin cannot delete or deactivate themselves.

## Profile (everyone)

- Change name, email and **language** (English or Italian) of the interface and of the API messages.
- Change password.
- List of active sessions (device, IP, last use) with "Sign out of this session" and "Sign out of all others".

## Screen authentication

Screens do **not** use user accounts: they identify themselves with the `public_key` in the URL (`/play/<public_key>`). Anyone who knows the URL can see that screen's content, but cannot change anything. If the URL is exposed, an admin regenerates the key.
