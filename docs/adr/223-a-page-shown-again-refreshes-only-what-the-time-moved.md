# 223. A page shown again the same day refreshes only what the time moved; slow jobs measured on the iPhone

- Status: accepted (by owner, 2026-11-22, in conversation: "Accept as written"); decision 2 amended by the owner, 2026-11-23, in conversation (the measure made complete: "Hopefully these diagnostics will be comprehensive enough to locate the issue", then "Okay"); its measure amended by ADR 226 (User Timing, one recorder); a probe of the database as the page is shown again, by the owner, 2026-11-23, in conversation (the second amendment: "Yes, build it", then "Go ahead with the diagnostics build"); amended by ADR 224 (a third measure: the first 30 s after showing, every hop); amended by ADR 232 if accepted (diagnostics at the launch)
- Date: 2026-11-22
- Amends: D156 and R-453's minute's turn ([DATA-03], [UI-100], [UI-108]): a clock jump within a day no longer refreshes everything

## Context

The owner, 2026-11-22: on the iPhone's native app, unlocking the phone after the screen has been off for more than about 2 minutes often shows "Working…" ([UI-92]) for many seconds, and taps made meanwhile act only after it goes. It doesn't happen every time (once not after 10 minutes off).

What the code does: shown again, the page runs the minute's turn at once (`whileShown`). The turn (`minuteTurn`, `apps/app/src/state/loading.ts`) takes a gap of more than `CLOCK_JUMP_MS` (2 minutes) for a wake or a clock set, and refreshes everything:
- the schema, every view and sidebar group;
- the open list's outline and its rows;
- every refresh step (the Trash, the selection, the reminders' plan);
- every view's count.

Sync reconnects at the same moment, and changes from other devices queue a second refresh. Taps wait their turn behind these jobs, by design ([CMD-47], ADR 053). The randomness fits a cost that depends on iOS: after a while locked, iOS may have slowed or partly freed the web view and its database worker, so a refresh's many first queries run cold; other times it hasn't, and the same refresh is quick.

Why the turn refreshes everything (D156, R-453): a jump means the reminders must be planned again, as the OS holds each one as a span from when it was planned. That needs the plan, not the rest: a gap within the same day changes only what depends on `now` (lists and counts whose filters name it, [FILT-22]), and data changed elsewhere arrives through sync's own change events (`onChange`, §3), which refresh as they always do.

## Decision

1. **A gap within the same day refreshes only what the time moved.** The minute's turn, finding the clock jumped but the day (date and zone) unchanged, does what each minute does (`minuteMoved`: the open list and the counts whose filters name `now`), and posts the reminders' plan (D156). A new day, or a zone change, still refreshes everything. Sync's changes refresh as before.
2. **Slow jobs are measured on the iPhone**, to see whether this was the cause or what else is. On iOS, each job that shows "Working…" (over a second) writes a line to the diagnostic log the wake log already is, with its name, its total and its slowest steps: "Busy 4.2 s: The minute (the outline 2.1 s, the counts 1.2 s)". Settings' section is renamed *Diagnostics* while it holds both; it and its buttons come off Settings before the launch with the wake log (ADR 208 decision 13).
3. **Taps keep waiting their turn** ([CMD-47]): what changes is how much runs before them.

## Where this lives

`apps/app/src/state/loading.ts` (`minuteTurn`: the plan posted on a jump within the day, `minuteMoved` otherwise as now); the reminders' plan job (`apps/app/src/state/reminders.ts`). The measure: the queue's runner (`apps/app/src/runner.ts`, where "Working…" starts), the refresh's steps timed, the line through the wake shell's `log` (a new step in core's `wake-log.ts`, its words there). Spec: [DATA-03] and [UI-100] (what a jump within a day refreshes), [UI-108] (the plan on a jump, unchanged in effect), [UI-113] (the busy lines, the section's name).

## Sync impact

None: reads only.

## Consequences

- Most unlocks do a minute's work instead of a full refresh; how much that removes, the busy lines say.
- If the lines show the cost is sync's catch-up or the cold database rather than the refresh, a later decision addresses that (sync's changes applied without a full reload, or the first query warmed).

## Revisit if

A busy line shows a slow job this doesn't touch.

## As built

- `minuteTurn` (`apps/app/src/state/loading.ts`): a new day refreshes; otherwise the minute moves (`minuteMoved`) and, the clock having jumped, the steps of `onJump` run: the reminders' plan posted (`reminders.ts`). Tests: `store.test.ts` (the views not read again, the minute moved), `reminders.test.ts` (the plan made again).
- The measure: the runner's `timed(label, step)` adds a step's time to the job running now; `slow` (on iOS, `slowJobLogger` in `apps/app/src/state/wakes.ts`, a listener on the measure since ADR 226; first `measureOf`) hears each job that showed "Working…" as it ends, and writes core's `busyDetail` as a `busy` entry of the wake log. Timed: the refresh's reads (the schema, the views, the sidebar groups, the outline, the rows, the counts) and each module's refresh step, now named where it is added (`onRefresh(label, step)`), and the minute's outline and counts. A line names the five slowest (as amended) steps of a tenth of a second or more.
- The section's heading, *Diagnostics*; its toasts "Diagnostics copied." and "Diagnostics cleared."; with nothing kept, "Nothing logged yet."

## Amendment (2026-11-23): the measure, complete

Build 2080's first lines, from the owner's iPhone (2026-11-23): `08:45 · Busy 15.1 s: Plan reminders as notifications are allowed now`, the job that held the taps after an unlock, with no steps named, as only the refresh's and the minute's steps were timed; and `08:22 · Busy 1288.9 s: Keep what is typed`, a save started as the app was hidden and finished when it was shown again, iOS having frozen it in between. No line for the minute: decision 1 did its part.

Decision 2 is amended so a line names what any job waited on, whatever the job: every database query and write and every call to the OS's notification centre is timed wherever it is made (`apps/app/src/job-measure.ts`: the storage and the notifier handed to the store are measured), beside the refresh's and the minute's steps; a line names the five slowest, with how many times each ran, and the reminders each cancel and schedule call carried; a job during which the app was hidden says for how long. Taking the OS's calls out of the queue, should they prove the cause, is ADR 224's (proposed).

## Amendment (2026-11-23, the second): a probe of the database as the page is shown again

Accepted (by owner, 2026-11-23, in conversation: "Yes, build it after we finish the current batch of website work", then "Go ahead with the diagnostics build", to the plan below as put to him). Build 2090's lines answered the first question and raised the next: after the iPhone was locked for 3 minutes with Cinnabar on screen, the first job on unlocking (planning reminders) took 12.1 s, 10.0 s of it two reads of this device's values (about 5 s each) and 2.0 s three database reads; no call to iOS was slow. The owner: "Why should anything on an iPhone take 12s? That's nuts!": find the cause, don't route around it. A read of Evolu's code found one place a read waits for seconds: its one queue per database, where queries, writes and every piece of sync work (made and applied as the connection reopens on a wake) run one at a time; and nothing in Evolu that waits exactly 5 s, which points as much at WebKit resuming the worker's threads. One measure tells them apart.

1. **A probe as the page is shown again** (iOS only, where the diagnostic log is): a query that reads nothing, through the same queue as every read, answered with the instant the database worker ran it by its own clock (storage's `ping`). Written to the log when its answer took a second or more, as a `shown` line ([UI-113]): the answer's time, the time until the worker ran it, and the longest the page itself was paused meanwhile (a 100 ms tick that came late: the page frozen, or its thread busy, not the database waiting).
2. **What Evolu did meanwhile:** Evolu's own log at debug level, through its public `console` option, its workers' events kept in memory in a ring of the newest 300 (iOS only, `keepEvoluEvents` before the first open; what its default output showed still goes to the browser's console), named in the `shown` line once each with its count. Not the page's own logging, which names every query and answer, the app's own reads and the probe's among them. An event is stamped as it reaches the page, so one a worker logged while the page was frozen counts as "meanwhile"; a resume busy enough to log more than 300 loses its earliest from the line.
3. **Reading it:** run long after it was sent, with Evolu's sync events between, is the queue; run long after with no worker events between and no pause, the worker held up (WebKit); a long pause, the page frozen or busy; run at once and answered late, the way back.
4. Like the rest of *Diagnostics*, off before the launch (ADR 208 decision 13).

Build 2125's line (2026-11-23, 21:52), "run after 4.0 s; the page paused 0.0 s at most; Evolu meanwhile: transportReplaced", is read in ADR 224 (rewritten), which proposes the next measure.

