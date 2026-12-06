# 225. The morning summary is Today's list as it will stand that morning, with a switch on each device

- Status: accepted (decisions 1, 2 and 4 by owner, 2026-11-23, in conversation: "What Today shows", "Per device", the switch "Default enabled"; decision 2 as amended the same day: the summary follows Today as the person has it, "Broken today filter/view means no today summary until it is fixed, along with an error message explanation in place of the summary, inside the notification", and "OK" to raw SQL by a query per day; decisions 3, 5 and 6 by owner's delegation, 2026-10-20, as the details they leave). Amended 2026-12-06 by the owner, in conversation ("Fix it in 4d", Phase 8 unit 4d): "needs repair" is the list's (`listNeedsRepair`): a Today whose grouping alone is gone still lists its tasks, ungrouped, so its summary is sent and its notice opens Today
- Date: 2026-11-23
- Amends: ADR 200 decision 43's morning summary ([UI-105]) and decision 44's Settings ([UI-106])

## Context

The owner, 2026-11-23: "The morning summary notification never fired on any device." Its rule ([UI-105]) names only tasks with a due date or a deadline that day, overdue ones not counted, and sends nothing on a day with none; the owner's Today tasks "all had do dates for today, not due or deadlines", so no summary was ever planned. The owner also asked for a switch: "there should probably be a 'Enable morning summary' toggle in the Settings … Default enabled."

## Decision

1. **The summary is Today's list as it will stand that morning.** For each of the planner's days, the tasks the Today view's filter matches with that day as today (as seeded, do dates, due dates and deadlines on or before it, overdue ones included: `open & (do <= today | due <= today | deadline <= today)`), read from the tasks as they are when it is planned; a day whose Today would be empty sends none. Every refresh plans again, so a task done meanwhile drops out.
2. **Today as the person has it: one definition.** The summary reads the Today view's own stored filter, the one the view editor changes, so a Today narrowed to `#work` gives a summary of `#work`, with nothing else to keep in step. Its rows are chosen with the filter's reference evaluator (`evaluateFilter`, that day as today) from one query; a filter with raw `sql:"…"`, which no row can be judged by, is run as its own query for each of the 7 days instead (within the planner's budget, measured at 10,000 tasks). *As built (D181, by owner's delegation, 2026-11-23):* one query with a column per day saying whether a task matches it (the filter compiled with that day as today), raw SQL included, as the evaluator and a query per day measured 455 ms and 1,425 ms against the 200 ms budget; 105 ms so. **A Today that can't be read sends no summary but says why** (the owner: "no today summary until it is fixed, along with an error message explanation in place of the summary, inside the notification"): at the morning time, titled "Today", its body "Today's filter needs repair: open Cinnabar to fix it." when the view needs repair for more than its grouping ([PROP-12], `listNeedsRepair`; amended 2026-12-06), or "There is no Today view: the morning summary lists it." when it was deleted; one such notification a day, as a summary would be, while the switch is on; clicking it opens the app (Today's editor when it needs repair).
3. **Its words keep [UI-105]'s form.** Titled "Today"; the first three named, timed ones first by time, then by title, each with its kinds that day ("do", "due", "deadline", and "overdue" for a date before that day: "Call mum (do), Pay rent (overdue), Send invoice (due) and 4 more"); a task with no title counted, never named. Kinds join as now ("due and deadline").
4. **A switch on each device, on by default.** Settings → Notifications: *Morning summary*, kept on this device only ([DATA-13]), on until turned off; off, this device plans no summary (its other reminders unchanged). Beside it, *Morning summary at* stays the synced morning time. A command and a key path as every setting has (ADR 173): `settings.morningSummaryOn`, `settings.morningSummaryOff`.
5. **The planner's room.** Summaries stay first (at most one a day, 7 days), then timed reminders up to 60 in all, as now.
6. **The diagnostic line** (ADR 223's amendment) says when the switch is off: "Planned 12 reminders; morning summary off on this device".

## Where this lives

Core: `packages/core/src/reminders.ts` (`summaryOf` from the day's Today tasks; the repair or missing-view notification) and `packages/core/src/morning-summary.ts` (`todayMornings`: Today's tasks for every morning, each day as today, in one query; `MORNING_SUMMARY`); the switch's key beside `NOTIFY` (`MORNING_SUMMARY`, this device's); commands in `packages/core/src/commands/notify.ts`. App: `apps/app/src/state/reminders.ts` (the switch read with `NOTIFY`); Settings' row in `NotificationSettings.vue`. Spec: [UI-105], [UI-106], [UI-108], [UI-113].

## Sync impact

None written: the switch is this device's ([DATA-13]); the plan writes nothing synced.

## Consequences

- With do dates, a summary comes every morning Today has something; with an overdue backlog, every morning (the switch turns it off).
- Editing Today changes the summary at the next plan; breaking it says so each morning until it is fixed.
- Reading Today's tasks for 7 days costs more than the near-dates query; the planner's 200 ms budget at 10,000 tasks ([UI-108]) holds it to one query for every morning (D181: 105 ms, raw SQL 90 ms), measured in `perf`.

## Revisit if

People want a summary of another view.
