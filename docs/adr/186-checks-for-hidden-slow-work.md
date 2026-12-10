# 186. Checks for hidden slow work: a reviewer item, per-action ceilings, 1,000 against 10,000, and a sweep at 10,000

- Status: accepted (by owner, 2026-10-31, in conversation: the four checks, split by cost, and when the sweep runs; the numbers by owner's delegation, 2026-10-20, D92); its wiring amended by ADR 226 (the ceilings a listener on the one measure)
- Date: 2026-11-01

## Context

The iPhone check found work that took seconds at 10,000 tasks while every test passed: a sheet's *Add* that scanned the list again for each row (P1: 5–8 s), a row height measured per row (P3: 926 ms), a refresh that reloaded every row (ADR 183). Each was found by a person on a device, not by a check. The tests run on the fixture (about 40 tasks), where a scan per row costs nothing; `test:perf` and `perf:browser` time a few named paths at 10,000, so a slow path they don't name goes unseen. The owner asked how such work could be found before a device does (2026-10-31), and accepted four checks, split by what they cost: the cheap ones in every run, the costly one at set times.

## Decision

1. **A reviewer item** (`docs/reviews/commit-review.md`, item 13): a scan of a list (`find`, `some`, `filter`, `includes`, `indexOf` over the rows, the selection or the tasks) inside a loop over a list, or in a function called once per row (a row's computed, a `map` over the rows), is a finding unless it reads a `Set` or `Map`; the finding says what it costs at 10,000.
2. **Ceilings per action in the end-to-end tests:** in dev builds the app counts, for each queued job, the storage queries it makes and the rows drawn after it (`apps/app/src/dev.ts`); every test's page fixture fails a job over either ceiling, as it fails a storage fault. The ceilings are D92's: measured over the suite, with room, and the same at any list size, so a job whose queries or rows grow with the list fails once a test has a large list (`large-list.spec.ts`), and one that queries per task fails at the fixture's size.

   *Amended (by owner, 2026-12-10, in conversation: B-261's cause and fix): a job's rows are those drawn from its start until two frames after it ends, or until the next job begins if that is sooner. Keys pressed faster than two frames (the browser chaos test, 5–20 ms apart, frames about 29 ms on a loaded Mac) otherwise charged each job the rows the next jobs drew as well: three keys each drawing one screen of rows (31 at 1,440 × 900) made 91, though no key drew more than a screen. Each drawn row is now charged to one job; a whole list is drawn in one render, so it still lands in one job and fails. A job's own rows drawn after the next job begins are charged to that next job, named after it.*
3. **1,000 against 10,000 in `test:perf`:** each path its budget times (`budget.test.ts`: opening a view, re-querying a filter, loading the schema) is timed at both sizes (the list scans of `list-scans.test.ts` already compare a scan with a set at 10,000), and its time at 10,000 may be at most 25 times its time at 1,000 (D92): work that grows with the list grows about 10 times, work that grows with its square about 100 times. A ratio, so it holds on any machine.
4. **`npm run perf:sweep`:** every command the palette offers on a task, a view and the app, run on the built app at 10,000 tasks in Chromium slowed four times (about an iPhone's speed, with margin), in the desktop's and the phone's arrangements; a main-thread task over 200 ms fails it, named by command, unless the command has its own limit, by name with its reason (`OWN_LONGEST_TASK_MS`; the owner, 2026-11-08: a step a little over that no one feels gets a limit of its own, not optimisation work): until the amendment of 2026-11-14, Export, at 400 ms, *Repeat…*, at 500 ms (R-437), and *Edit in the row*, at 250 ms (R-438); since it, none is needed (the empty table, `OWN_LONGEST_TASK_MS`, removed: R-480); a command a little over the limit again gets a named limit of its own, with the owner's yes, as the 2026-11-08 rule says. Alone, as every timing is (ADR 051). It runs with each scoped review (ADR 170), before a deploy to a device, and after a risky unit (start-up, sync, the queue, the list); `test:report` says when it is due, as it says a scoped review is.

   *Amended (by owner, 2026-11-14, in conversation: R-416's question, yes): each command the sweep runs, and its undo and redo, is sampled by Chromium's profiler at 10 ms (not the palette's search or a context's set-up), and a step over its limit keeps its profile (`.cpuprofile`, beside the run's report, listed at its end), so a stray long task names its own stack.*

   *Amended (by owner, 2026-11-14, in conversation: "we should care about something that is grossly inefficient or taking too much time"): a step's longest task may be 500 ms at 4 times slower (about 125 ms in use), not 200; the three commands with limits of their own (Export, *Repeat…*, *Edit in the row*) are under it. A limit sits at about twice what is measured, so a busy machine passes it and work that grows with the list fails it.*

## Consequences

- Items 1–3 cost nothing a person waits for: a reviewer's reading, two counters in dev builds, one more seed in `test:perf`.
- The sweep takes minutes, so it isn't in the full run; between sweeps a slow command the other checks miss can still land, found at the next sweep, not on the device.
- A job that must draw many rows or make many queries (the start, an import) gets a reasoned exception where it is queued, as any rule does (`docs/architecture.md` §7).

## Where this lives

- `docs/reviews/commit-review.md` (item 13).
- `apps/app/src/job-ceilings.ts` (the ceilings and the counting, with its tests), wired in dev builds by `jobCeilings` (`apps/app/src/dev.ts`) as a listener on the store's measure (ADR 226; once through the runner's `around`); `tests/e2e/support/fixtures.ts` fails a test on a job over them (`CEILING_LOG`).
- `tests/perf/budget.test.ts` (1,000 against 10,000).
- `npm run perf:sweep`: `playwright.sweep.config.ts` and `tests/perf/sweep.spec.ts`. Each command runs as the palette's Enter runs it (`onPick`), and is undone after through its toast's Undo when it offers one, so the next finds the list as it was; the palette's own search is timed once, apart. It opens the palette with a task selected, with none, with a quick filter applied, in the Trash with a deleted task selected, and (the phone's) while selecting; every command `paletteCommands` (the registry) can list is run in one of them, or excused for its arrangement in `NOT_REACHED` with a reason (sync's, offered only while syncing; the update's, only while a version waits), and the sweep fails on one that is neither. When due: `scripts/arch/periodic.ts`'s scoped-review line, in `test:report` and `verify:commit`, and `docs/reviews/prompt.md`'s scoped review, which runs it first and records its result.

## Sync impact

None: checks only.
