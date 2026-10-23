# 181. The list first: the start repairs after the first view, and a refresh counts after the rows

- Status: accepted (by owner's delegation, 2026-10-20), D48; the owner asked for a start with no noticeable wait (2026-10-23)
- Date: 2026-10-23
- Amends: ADR 159 (decision 4: what the start job does, and in what order), ADR 057 (the start's repairs run in the job after it), ADR 083 and 086 (the start's seeding and its repairs' toast), ADR 178 (decision 3: how the start is timed)

## Context

A start at 10,000 tasks took 865 ms to a settled queue in Chromium (ADR 178's benchmark, which then timed the start to the end of its job), 638 ms to the first row; an empty account's, 205 ms (loading the page and opening Evolu). Every query of a start, timed in the built app (2026-10-23):
- the repairs (`maintenance`): about 240 ms, every row read to find loops, every property's values for the old-type repair, …;
- the schema, the views, the settings: about 45 ms;
- the sidebar's counts (`viewCounts`, the whole `tasks_v` and one sum per view): 107 ms;
- the first view's outline, rows and open counts: about 115 ms.

The list is drawn only after all of them: the start job runs the repairs, then a refresh, which counts before it lays out the view. Vue draws between the awaits of a job, so what comes before the rows in a job is time the person waits for the list.

Neither has to come first. The repairs exist because sync and imports can store what the write checks refuse; every reader already tolerates that (`docs/architecture.md` §4 rule 3, `stored-readers.test.ts`), so a view read before them shows what it would after, at worst as "needs repair". The counts are the sidebar's and the header's numbers.

## Decision

1. **The start job seeds a new account, then refreshes; the repairs are the next job** (`post`, 'Repair the account'), with their toast ([TREE-09]) as before. They run after the change signal is subscribed, so a repair's writes refresh the list as any change does (ADR 057), and a key pressed meanwhile waits its turn as before.
2. **A refresh lays out the view and loads its rows before it counts the views.** The counts follow in the same job, so no key runs between them; the sidebar's and the header's numbers show about 0.1 s after the list at 10,000 tasks.

3. **The benchmark times the start to the first row**, from the page (a `MutationObserver`), and to the queue's settling; the first within 1 s, the second within 2 s, on an M-series Mac.
4. **The start counts the views in a job of its own** ('Count the views'), queued before the repairs (amended 2026-10-23, D49). The page is drawn only once the start job ends, so the counts inside it (80–100 ms at 10,000 tasks) were time before the first row; a refresh after the start still counts last in its own job (decision 2). Until that job ends the sidebar shows no numbers and the header the list's own count ([UI-04]'s fallback for a view without one).

## Where this lives

`apps/app/src/store.ts` (the start job), `apps/app/src/changes.ts` (`start`: the change signal heard, and the repairs queued as the next job), `apps/app/src/state/loading.ts` (`refresh`'s order; `showList` and `countViews`, its halves, for the start); a store test of the order (the rows before the repairs and the counts); ADR 178's benchmark times the start.

## Sync impact

None: the same repairs, written the same way, one job later; nothing else writes at start (§4 rule 4).

## Consequences

- Measured (ADR 178's benchmark, which now times the first row from the page, since Playwright's own check waits for a free main thread): the first row at start 638 → 500 ms in Chromium at 10,000 tasks; the queue settles at about 830 ms either way. The page draws only when the start job has ended, so decision 2 helps every later refresh (about 100 ms sooner after a change), not the start.
- Measured after decision 4 (2026-10-23, two runs): the first row 486 → 403–409 ms in Chromium; the queue settles at about 830 ms as before. Of the rest, about 0.25 s is the page and Evolu opening, the schema's first read about 0.1 s, the first view's outline and rows about 0.2 s.
- A repair that fails at start is reported as any job's failure ([UI-73]'s banner or a toast), and the account opens: before, the start failed with "couldn't open".
- The store calls the halves; tests that seed and repair at once use core's `seedThenRepair` (the former `startAccount`, moved to `testing.ts` by R-249).
- For a moment the sidebar's and the header's numbers are the previous refresh's (at start, none: decision 4), and a stored problem a repair fixes shows as it is stored (as on any device before its next start).
