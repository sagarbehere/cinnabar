# 178. Indexes on Evolu by id, one index list for both adapters, and a benchmark in the browser

- Status: accepted (by owner's delegation, 2026-10-20), D45; the owner asked for the measurement, the benchmark and the fix (2026-10-23, B-48); amended by ADR 181 (the start timed to the first row, from the page; the queue's settling budgeted apart), ADR 183 (a scroll timed; the completion is of a task with no subtasks, 650 ms); [UI-36]'s budget raised to 300 ms (the owner, 2026-11-14, f5875ca)
- Date: 2026-10-23
- Amends: ADR 051 (the browser benchmark, a step of its own beside `test:perf`)

## Context

B-48: on the owner's iPhone with 10,000 tasks a view took 3–5 s, a start 12 s, a completion 7–10 s; in Node, Today's first open cost 72 + 33 ms on the SQLite stand-in and 1,493 + 1,560 ms on Evolu. [UI-36]'s 150 ms was checked only on the stand-in.

Measured 2026-10-23 (Node, 10,000 tasks from `seedLarge` on the stand-in, exported and imported into Evolu in one batched import, 5.3 s; the same SQL timed through plain better-sqlite3 on Evolu's own file):
- **The time is SQLite's, not Evolu's.** Today's outline query takes 1,380 ms on Evolu's file through plain better-sqlite3, against 59 ms on the stand-in: the plan, not Evolu's worker.
- **Evolu's tables have no index on `id`.** Their primary key is (`ownerId`, `id`), `WITHOUT ROWID`; the stand-in's is `id`. `tasks_v`'s correlated subquery that finds a task by id (`SEARCH q USING INDEX sqlite_autoindex_task_1 (id=?)` on the stand-in) is `SCAN q` on Evolu: every task scanned once per task, O(n²). Every join on `task_prop`, `task_tag` and `task_option` builds an automatic index on each run.
- **Today's two queries on Evolu's file** (outline, rows), in ms: as Evolu makes it 1,366 / 1,428; with `ANALYZE` only 54 / 105; with the stand-in's four indexes only 15,796 / 15,737 (the planner, without statistics, walks `task` by `parent_id` for the lookup by id: B-48's "10× slower"); the four with `ANALYZE` 50 / 31; an index on `id` alone 56 / 114; **`id` and the four 52 / 32, with or without `ANALYZE`**, the stand-in's 59 / 29.
- **In the browser** (the built web app on the Mac, the benchmark below, before the fix): Chromium: the import 15.2 s, a view's first open 2.0–5.9 s, a completion 2.0 s, a start 10.9 s; WebKit: 7.3 s, 1.5–4.6 s, 1.5 s, and a start not back in 2 minutes.

## Decision

1. **One index list, owned by storage** (`INDEXES`, `packages/storage/src/schema.ts`): an index on `id` for every synced table (`SCHEMA`'s), and the stand-in's four (`task (parent_id)`, `task_prop (task_id, property_id)`, `task_tag (task_id, tag)`, `task_option (task_id, property_id)`). The stand-in's `CREATE INDEX` statements and Evolu's `indexes` option are both made from it, so the two can't differ again; a test compares the indexes each adapter's database holds with the list. On the stand-in the `id` index repeats its primary key and costs nothing worth saving.
2. **No `ANALYZE`.** With these indexes no lookup by id scans a table, and Today's two queries cost what they cost on the stand-in, without statistics (some plans still differ: the subtree count scans `task` once per query, about 10 ms, B-51); statistics would need running again as the data grows (Evolu runs neither `ANALYZE` nor `PRAGMA optimize`), and a stale one can pick a worse plan than none.
3. **A benchmark in the browser** (`tests/perf/browser.spec.ts`, `playwright.perf.config.ts`): the built app in Chromium and WebKit, one test, one worker, no retry, importing `largeExport(10_000)` through Settings → Data, then timing in the page each built-in view's first open (Evolu answers a repeat from its cache, B-42), a completion and a start. It is a step of its own in the full run, `npm run perf:browser`, after the Node budget (`test:perf`), alone (ADR 051), only on an M-series Mac (elsewhere the import alone may outlast the import helper's wait), with no trace and no coverage recording, which would slow the pages it times. On an M-series Mac, [UI-36]'s 150 ms is enforced on Today's first open (the view `tests/perf/measure.ts` opens); every other first open, the completion, the start and the import get budgets of about twice what the fix measured (800 ms, 200 ms, 2 s, 30 s; 350 and 120 ms since ADR 179; the completion, of a task with no subtasks, 650 ms since ADR 183), so a regression of the B-48 kind (tenfold) fails. The start is timed only where the browser keeps the data: Playwright's WebKit keeps none ([UI-73]'s "can't store data permanently"), so its reload starts empty, which B-48's "not back in 2 minutes" was.

## Where this lives

`packages/storage/src/schema.ts` (`INDEXES`, `createTablesSql`), `packages/storage/src/evolu/open.ts` (`indexes`), a storage test of both databases' indexes; `tests/perf/browser.spec.ts`, `playwright.perf.config.ts`, `package.json`'s `perf:browser`, the full run's steps (`fullRunSteps`, `BROWSER_STEPS`); `docs/process.md`.

## Sync impact

None: indexes are local to each database and hold nothing that syncs. Evolu creates a declared index on open and drops one no longer declared.

## Consequences

- After the fix (the same benchmark): Chromium: the import 15.8 s, first opens 118–377 ms (Today 118), a completion 81 ms (in fact [TREE-11]'s question opening: ADR 183), a start 0.87 s; WebKit: 7.4 s, 120–269 ms (Today 122), 97 ms. In Node on Evolu every built-in view's first open is 72–120 ms (the stand-in's 50–91).
- Each write keeps more indexes up to date: the import's time didn't move (15.2 → 15.8 s in Chromium, 7.3 → 7.4 s in WebKit, 5.3 → 5.4 s in Node).
- Left: every view still builds `tasks_v` over every task, about 60 ms in native SQLite and twice that in the browser's, so views with many rows (Upcoming, Anytime) take 250–380 ms in the browser (B-51); the import of 10,000 tasks takes 7–16 s (B-52).
- `perf:browser` needs the browsers and a build: it takes the time of an import of 10,000 tasks in each. WebKit's start has no guard: Playwright's WebKit keeps no data across a reload (B-53).

## Revisit if

A query the benchmark doesn't time is slow on Evolu: add it to the benchmark, then read its plan the same way (`EXPLAIN QUERY PLAN` on Evolu's file).
