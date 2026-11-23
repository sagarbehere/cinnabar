# 224. The calls to the OS's notification centre run outside the queue, so a slow answer never holds a tap

- Status: proposed (the owner to accept, once ADR 223's complete measure has shown where the time goes)
- Date: 2026-11-23
- Amends: ADR 200 decision 46's planner as R-440 placed it (the plan a job of its own); [UI-106], [UI-108]

## Context

Build 2080 on the owner's iPhone, 2026-11-23, unlocked with the app open: "Working…" for many seconds, the app unusable, and the diagnostic log's line `08:45 · Busy 15.1 s: Plan reminders as notifications are allowed now`. That job is the page shown again with notifications on (R-457's recheck, `reminders.ts`'s `shown`): it asks the OS for the permission, reads the tasks to plan, asks the OS what it holds, and cancels and schedules what differs. It runs in the one queue (ADR 053), so every tap waits behind it ([CMD-47]).

ADR 223's first measure didn't time its steps; its amendment (2026-11-23) times every call to the OS and every database query, so the next build's line says which part took the 15 seconds. The hypothesis: the OS's calls right after an unlock, while iOS is still waking the app, and perhaps scheduling up to 60 reminders. The minute's turn, which reads the database at the same moment, didn't show as slow.

The class is B-145's (no call to the OS awaited in the start or a refresh), one level up: a call to the OS awaited inside any queued job holds every tap behind it, however rare its slowness.

## Decision (proposed)

1. **The plan splits at the OS.** Inside the queue, as now, only what reads the app's state: the switch, the tasks to plan (`upcomingReminders`), and the plan's result for Settings (`full`). Outside it, in an order of its own (one chain, `oneWaiting`'s rule: one waiting at most), the OS's part: the permission, what it holds, the cancels and the schedules (`reminderChanges` decides them from the plan and what is held, as now).
2. **What the OS says comes back into the queue** as a small job that only sets state (the permission and `full` for Settings), so Settings' words follow it as they do now.
3. **The order stays safe:** a plan made later always wins (each OS exchange carries the plan it was made from; one that finds a newer plan made meanwhile stops), so a slow exchange never overwrites a newer one.
4. Taps no longer wait on the OS; "Working…" shows only for the app's own work.

## Sync impact

None: the plan writes nothing synced ([UI-108]).

## Consequences

- An unlock's recheck costs the queue a database read, not a round trip to iOS.
- A second order (the OS's chain) beside the queue: its rule is decision 3's, tested with a slow fake notifier.

## Revisit if

The measure shows the time is the database's or the plan's own, not the OS's: then this ADR is moot and the next step is there.
