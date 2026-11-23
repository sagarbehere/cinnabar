# 225. The morning summary is Today's list as it will stand that morning, with a switch on each device

- Status: accepted (decisions 1 and 4 by owner, 2026-11-23, in conversation: "What Today shows", "Per device", the switch "Default enabled"; decisions 2, 3, 5 and 6 by owner's delegation, 2026-10-20, as the details they leave)
- Date: 2026-11-23
- Amends: ADR 200 decision 43's morning summary ([UI-105]) and decision 44's Settings ([UI-106])

## Context

The owner, 2026-11-23: "The morning summary notification never fired on any device." Its rule ([UI-105]) names only tasks with a due date or a deadline that day, overdue ones not counted, and sends nothing on a day with none; the owner's Today tasks "all had do dates for today, not due or deadlines", so no summary was ever planned. The owner also asked for a switch: "there should probably be a 'Enable morning summary' toggle in the Settings … Default enabled."

## Decision

1. **The summary is Today's list as it will stand that morning.** For each of the planner's days, the tasks the built-in Today view's filter matches with that day as today (do dates, due dates and deadlines on or before it, overdue ones included, as Today shows them: `open & (do <= today | due <= today | deadline <= today)`), read from the tasks as they are when it is planned; a day whose Today would be empty sends none. Every refresh plans again, so a task done meanwhile drops out.
2. **The built-in filter, not the view as edited.** The summary reads the built-in Today filter (the seed's), not the Today view's stored filter: a Today the person narrowed for the screen ("only #work") isn't what the morning should count, and a deleted or broken Today view leaves the summary as it was. (Delegation: the owner said "what Today shows"; this is the reading that stays predictable.)
3. **Its words keep [UI-105]'s form.** Titled "Today"; the first three named, timed ones first by time, then by title, each with its kinds that day ("do", "due", "deadline", and "overdue" for a date before that day: "Pay rent (overdue), Call mum (do), Send invoice (due) and 4 more"); a task with no title counted, never named. Kinds join as now ("due and deadline").
4. **A switch on each device, on by default.** Settings → Notifications: *Morning summary*, kept on this device only ([DATA-13]), on until turned off; off, this device plans no summary (its other reminders unchanged). Beside it, *Morning summary at* stays the synced morning time. A command and a key path as every setting has (ADR 173): `settings.morningSummaryOn`, `settings.morningSummaryOff`.
5. **The planner's room.** Summaries stay first (at most one a day, 7 days), then timed reminders up to 60 in all, as now.
6. **The diagnostic line** (ADR 223's amendment) says when the switch is off: "Planned 12 reminders; morning summary off on this device".

## Where this lives

Core: `packages/core/src/reminders.ts` (`summaryOf` from the day's Today tasks; `reminderTasks` reading them for the 7 days, the built-in Today filter compiled with each day as today); the switch's key beside `NOTIFY` (`MORNING_SUMMARY`, this device's); commands in `packages/core/src/commands/notify.ts`. App: `apps/app/src/state/reminders.ts` (the switch read with `NOTIFY`); Settings' row in `NotificationSettings.vue`. Spec: [UI-105], [UI-106], [UI-108], [UI-113].

## Sync impact

None written: the switch is this device's ([DATA-13]); the plan writes nothing synced.

## Consequences

- With do dates, a summary comes every morning Today has something; with an overdue backlog, every morning (the switch turns it off).
- Reading Today's tasks for 7 days costs more than the near-dates query; the planner's 200 ms budget at 10,000 tasks ([UI-108]) holds it to one query per day at most, measured in `perf`.

## Revisit if

People want the summary to follow an edited Today, or a summary of another view.
