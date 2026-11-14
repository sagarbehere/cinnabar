# 177. A slow job holds the queue: no watchdog releases it, and slowness is never a storage fault

- Status: accepted (by owner's delegation, 2026-10-20), D44; the owner asked for the outcome (2026-10-23, B-47: "the queue's watchdog must never start the next job while a slow one still runs, and a slow device must not show the storage-fault banner"); amended by ADR 182 (a command's dialog takes "Working…"'s place); [UI-36]'s budget, which `BUSY_AFTER_MS` stays well past, raised to 300 ms (the owner, 2026-11-14, f5875ca)
- Date: 2026-10-23
- Amends: ADR 053 (decisions 3 and 4: the watchdog), ADR 052 (the watchdog no longer stays for a hang the adapter can't see), ADR 175 (decision 4: there is no watchdog time left to count), ADR 055 (a consequence: a hung write is no longer released after 10 s)

## Context

ADR 053 decision 4 released a queued job that hadn't settled after 10 s (`QUEUE_WATCHDOG_MS`), reported it as a storage fault ([UI-73]'s banner, until restart), and ran the next job, "since only storage can leave a job hanging that long". On the owner's iPhone with 10,000 tasks (2026-10-23, B-47) an import, a completion and loading rows while scrolling each passed 10 s on a healthy database: each raised the banner, and the next job ran while the released one still wrote. After one completion the task below the completed one showed a tick: two jobs at once, which the queue exists to prevent (ADR 053, [CMD-47]). ADR 159 had already taken start-up off the watchdog for the same reason.

What the watchdog still caught: a write that never settles. Since ADR 052 the Evolu adapter settles a failed write itself (`pendingWrites`, `packages/storage/src/evolu/adapter.ts`: an Evolu error or a refused database rejects the writes waiting with `StorageWriteError`), so a real storage failure reaches the banner without a timer. What remains is a hang no one reports (Evolu #734, ADR 094, or a nested `enqueue`, ADR 053 decision 3). A timer can't tell that from a slow device; whatever it decides on a hunch is wrong for one of them.

## Decision

1. **A job is never released.** The next job starts only once the one before it has settled, however long it takes; `StuckJobError` and `QUEUE_WATCHDOG_MS` go, and `enqueueOrThrow` differs from `enqueue` only in who gets its error (ADR 159).
2. **Time is never a storage fault.** The banner comes only from storage's own report (`StorageWriteError`, and the faults App.vue already shows). A slow device, a page frozen while hidden (ADR 175) or a hang shows no banner.
3. **A slow job says so** ([UI-92]): while the running job has taken longer than `BUSY_AFTER_MS` (1 s, past [UI-36]'s 150 ms with room to spare, so ordinary work never flickers it), "Working…" shows in the toasts' place, a polite status that covers no control and takes no key; keys still queue behind the job. After `BUSY_LONG_MS` (30 s, twice the slowest job measured on the iPhone) it says "Still working. If this doesn’t finish, quit and reopen <app name>.", the way out a hang needs, without claiming a fault it can't know. It goes the moment the job settles.
4. **The runner reports, the store shows.** `createRunner` takes `busy` (a `BusyClock`: its two times and `show(state)`, the state `'idle' | 'working' | 'long'`), shown as the running job crosses each time and when it settles; it keeps one pair of timers for the job in its turn, started when the job starts, not when it is queued.
5. **Decision 3 of ADR 053 stands with a new consequence:** a job that awaits a nested `enqueue` now waits for itself for good, under "Still working…", rather than for 10 s. The rule (`docs/architecture.md` §3, the reviewer) stays its guard, and the runner's test shows the case.

## Where this lives

- `apps/app/src/runner.ts` (`createRunner({ report, busy })`, `BusyClock`, the timers), its tests: a slow job holds the next until it settles; no report for time; the busy states at 1 s and 30 s and back to idle; a nested `enqueue` never released.
- `packages/ui/src/logic/timing.ts`: `BUSY_AFTER_MS`, `BUSY_LONG_MS` replace `QUEUE_WATCHDOG_MS`. The words in `packages/core` beside the queue's other wording (`BUSY_TEXT`, `BusyState`, `packages/core/src/busy.ts`). `apps/app/src/store.ts` (`state.busy`); App.vue hands it to `Toast.vue`, which shows it above the toast in a status region of its own; an end-to-end test of the notice with a held job.
- [CMD-47] and [UI-92] in `docs/spec/`.

## Sync impact

None. It orders this device's own writes; with decision 1, it never lets two of them interleave.

## Consequences

- No more false banners on a slow device, and no more two jobs at once.
- A real hang leaves the app waiting, with words saying what to do, until the person reopens it; before, it showed the banner and carried on beside a write that might still land. Every key typed meanwhile waits too, and runs once the hang ends (if it does).
- The speed itself is B-48's.

## Revisit if

A hang that storage could report is seen in use: report it from the adapter (as ADR 052 did for refusals), not from a timer.
