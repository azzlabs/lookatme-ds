# 11 — Scheduling

Each screen has a **default channel** and zero or more **schedule rules** that, in given time windows or dates, put another channel on air.

## Rule

| Field                  | Meaning                                                                                            |
| ---------------------- | -------------------------------------------------------------------------------------------------- |
| `channelId`            | channel to show                                                                                    |
| `daysOfWeek`           | days of the week on which it applies (bitmask: Mon=1, Tue=2, Wed=4, Thu=8, Fri=16, Sat=32, Sun=64) |
| `startTime`, `endTime` | `HH:MM` time window (start included, end excluded); empty = all day                                |
| `startDate`, `endDate` | validity period (bounds inclusive); empty = always                                                 |
| `priority`             | integer; on overlap the highest value wins                                                         |
| `isEnabled`            | rule active or suspended                                                                           |

Times and dates are interpreted in the installation's **global time zone** (`settings.timezone`), the same for all screens and independent of the device clock. As the current instant the player uses the server's time (the device's time corrected by the offset computed via WebSocket, see [06](06-screens-player.md#clock)), so even a device with a wrong clock switches channel at the right time.

Examples:

- "Breakfast menu" Mon–Fri 07:00–11:00, priority 10.
- "Black Friday promo" from 28/11 to 01/12, all day, priority 50 (also covers the menu).
- "Night" every day 22:00–06:00 (crosses midnight), priority 5.

## Resolution algorithm

A pure function in `shared/schedule.ts`, used **identically** by player, server and dashboard:

```
resolveChannel(now, timezone, schedules, defaultChannelId) → { channelId, scheduleId | null, until }
```

1. Converts `now` to local time in the global time zone.
2. Considers the active rules (`isEnabled`) that match `now`:
   - the local date is within `[startDate, endDate]`;
   - the day is in `daysOfWeek`;
   - the time is in `[startTime, endTime)`.
   - A window crossing midnight (`endTime ≤ startTime`): the part after midnight belongs to the **start** day; so for 02:00 on Saturday it checks whether Friday is among the days and within the validity period.
3. Among the matching rules it picks the one with the highest `priority`; on a tie, the most recently updated one (`updated_at`), then the one with the highest `id`.
4. If no rule matches → `defaultChannelId`; if that is null → no channel ("No content scheduled" page).
5. `until` is the next instant at which the result could change (the nearest among rule starts and ends), used by the player to schedule the next check and by the dashboard for "on air until…".

The player re-evaluates the function at every `until`, in any case at least every 60 s, and on every new manifest. If the channel changes, the current slide is interrupted and the new channel starts with its entering transition.

DST transitions: IANA time zones are handled with `Intl` (no library). A time that doesn't exist (e.g. 02:30 on the day clocks go forward) is moved forward by the length of the gap, i.e. to 03:30 (like `Temporal` with "compatible" disambiguation); on the day clocks go back a window that includes 02:00–03:00 lasts one hour longer.

Besides the rules, the manifest contains the channels that can go on air (default and scheduled) and the player downloads their media in advance, so the channel switch works even without a network. If no slide of the channel loads, the player shows the clock page until one succeeds.

## Timeline

`GET /api/screens/:id/timeline?from=YYYY-MM-DD&to=YYYY-MM-DD` (at most 62 days) returns the intervals computed by applying the algorithm over the whole period, to draw the calendar in the dashboard. `GET /api/schedules/upcoming?hours=24` returns the upcoming channel switches of all screens for the "Upcoming schedule changes" card.

## Interface

- Weekly **calendar view** per screen: hour rows 00–24, day columns; blocks colored by channel (color derived from the channel id); below the rule blocks, a thin band shows the effective result (which channel actually goes on air).
- Click on an empty slot or drag over several hours → creates a prefilled rule.
- Click on a block → edit in a side panel.
- **List view** of the rules with filters (active, expired, future).
- Warning when a rule is always covered by another with a higher priority (it would never go on air).

## ⏭ Phase 2

- Rules on **screen groups**.
- **Immediate override** ("Put on air now for 30 minutes" from the screen's page): a temporary rule with maximum priority.
- Scheduling at channel-item level by time windows (today there is only the date-based validity window).
