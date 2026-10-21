# 035. Dates can carry a time of day: floating for do, fixed to a timezone for due and deadline; a synced home timezone

- Status: accepted (by owner, 2026-09-30, with the suggested answers to the open decisions); amended by ADR 069 (its new columns are named inside the prefixes `do_`, `due_`, `deadline_`, and `now` is a reserved key); amended by ADR 128 (only decision 3, the home time zone, is Phase 4's, the agent's phase, Phase 6 since ADR 136; the rest waits)
- Date: 2026-09-30
- Scheduled: Phase 4 (owner's choice), alongside sync and the agent; since ADR 128 (Q39 (b)), only decision 3 is Phase 4's; ADR 136 moved it, with the agent, to Phase 6 ([DATA-42]).
- Amends: [DATA-02] (date fields stay floating dates, now with an optional time), [DATA-10] (`do_time`), [CMD-21] (typed times are kept, not dropped), [FILT-09] (relative values include `now` and hours). Prepares Phase 6 (recurrence, notifications).

## Context

Every date in the app is a floating calendar date (`YYYY-MM-DD`, [DATA-02]): "due 2 October" means 2 October wherever you are, and is never converted. Timestamps of events (created, updated, completed, deleted) are UTC instants shown in local time. "Today" is each device's own local date ([DATA-03]). `do_time` exists in the data model but nothing uses it; the date picker drops a typed time.

The owner wants times: "do on 2 October at 13:00", "deadline 3 October at 17:00". The first idea, storing every date-time as a UTC instant and showing it in each device's timezone, is right for moments but fails in three ways (discussed 2026-09-30):

1. **Dates without a time would move.** "Due 2 Oct" stored as an instant is 1 Oct 18:30 UTC, which a device in San Francisco shows as 1 October.
2. **An instant loses the meaning.** "Gym at 7:00" set in India would show as 3:30 in London; and a repeating "every Monday 9:00" drifts by an hour across a daylight-saving change. Calendars store the wall-clock time with its timezone and derive the instant.
3. **SQLite can't convert timezones.** Filters run in SQL, which has no timezone rules, so comparisons need either an instant stored with the task or plain wall-clock text.

And "today" needs a timezone even without times: the agent on the VPS would take the server's (probably UTC) and be a day behind between midnight and 5:30 in India.

## Decision

1. **Dates stay dates.** `do_date`, `due_date`, `deadline` and date properties keep their floating `YYYY-MM-DD` value. A time is optional; a task without one behaves exactly as today.
2. **A time is stored beside its date, as wall-clock `HH:MM`**, plus, for a fixed time, the IANA timezone it was set in (e.g. `Asia/Kolkata`) and the UTC instant it names:
   - **Do: floating.** "13:00" means 13:00 wherever you are; no timezone is stored. Floating times compare as local wall-clock text (`2026-10-02 13:00` against the device's local "now"), so SQL needs no timezone.
   - **Due and deadline: fixed.** The timezone is the device's when the time is set; the instant is stored so SQL compares instants. Shown in the viewing device's local time (so a 17:00 IST deadline reads 12:30 in London), with the original zone in the detail pane when it differs.
   - **Date properties:** fixed, like deadlines (decision 1).
   - The storage allows either kind on any field; the rule above picks it. A per-task "wherever I am" switch can come later without changing the data.
3. **A synced "home timezone" setting** (default: the device's zone when the account is created) is the timezone of anything without a device of its own: the agent's "today", "tomorrow", "now" and every time it sets. A device uses its own zone for its own "today"; the agent and the relay-side replica use the home zone. Settings → General shows it.
4. **The filter language gains `now` and hours:** `deadline < now`, `due within next 3h`. Date comparisons on a field with a time compare the time too (a deadline at 17:00 today is not yet `< now` at 16:00); comparisons against a day (`do <= today`) keep meaning "that day, at any time".
5. **Overdue is time-aware:** a fixed deadline at 17:00 is overdue from 17:01, so the list refreshes as the clock passes due times, not only at midnight.
6. **The pickers take a time:** the date picker gets an optional time; typed input keeps it ("tomorrow 5pm", "fri 13:00"). Chips show it ("Fri 2 Oct 13:00"). On the same day, timed tasks sort before untimed ones.
7. **Inherited dates carry their time** ([DATA-31]).
8. **A drop rule or command that sets a date on a task that has a time keeps the time** (decision 2).
9. **Tests run under several timezones** (India, UTC, and one with daylight saving), since these bugs only show away from the author's zone.

## Decisions settled by the owner (2026-09-30)

1. Date properties are fixed, like deadlines.
2. Setting a date on a task that has a time (a drop rule, a command) keeps the time.
3. The detail pane shows a fixed time's original zone only when it differs from the device's.
4. A restored or new device keeps the synced home timezone.

## Consequences

- New synced columns (append-only, [DATA-23]): for due and deadline a time, a zone and an instant each; for do a time (reusing `do_time`); date property values gain an optional time and zone in their JSON. Existing data needs no migration: no time means none.
- The filter compiler gains a second path for timed values; the round-trip and property tests extend to times. The reference evaluator must agree with SQL across timezones.
- Export and import carry the new columns unchanged.
- Phase 6 builds recurrence and notifications on this: a repeat is computed in the task's zone (fixed) or the device's (floating), so daylight saving never shifts it.

## Revisit if

The owner finds they want a floating deadline (or a fixed do) often enough to need the per-task switch.
