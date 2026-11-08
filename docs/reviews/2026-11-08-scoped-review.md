# Scoped review, 2026-11-08 (ADR 170)

Reviewed up to: `1e8e17d`

**The sweep** (`perf:sweep`, run by the author at `72117e9`, whose product code is the same as `c73da0e`; `1e8e17d`, which came after it, changes only `docs/`). The first run, both arrangements, took 26.4 min. The desktop passed. The phone **failed one step**: *Export all data (JSON)* (`data.export`) on *a task*, whose longest main-thread task was 224 ms (the limit is 200). Another Claude session was building a different project on the same Mac during that run. A rerun of the phone arrangement alone (`--project sweep-phone`, 13.7 min) passed: 128 commands, none over. The longest steps were the excused writes of every task (`WRITES_EVERY_TASK`), 610 ms and below. Because the range added ten `task` columns that the export now carries, the step over is a finding of its own: R-381.

Range: `346ca73..1e8e17d`. The product commits are:
- e86daae, 54c1681, c18a507, a94da6e, c9e2d7c: R-367–R-372.
- cfd06fb, 3faafa2: B-121.
- 1a5159a, cc108fe, cf0290b, 39cbedc, 84b5f2f, c73da0e: Phase 6 unit 1a–1c.

The docs commits are ADR 199, ADR 200 with its section E, ADR 201 and ADR 202.

The concepts reviewed:
- The date group:
  - `DATE_GROUPS`;
  - `COLUMN_GROUPS`;
  - `dateGroup` and `editedGroups`;
  - `TaskPatch`;
  - the `date-group-write` signature.
- The clock's times: `zonedInstant`, `isInstant`, `instantFits`, `isKnownZone`.
- `tasks_v`'s reads of a group: `storedFollower`, `isInstantSql`, inheritance of a whole group on both walks.
- `ownGroupOf` and `keptGroupOf`.
- The instant's repair.
- Import's checks (`dateGroupProblems`).
- The reader tests and the two-replica tests.
- The export of the new columns.
- B-121's list reader and writer (`readBoxList`, `formatBoxList`, the `'edit'` style).
- `useCompletionList`.
- ADR 201's once-only rewrite.
- ADR 202's deploy per unit.

R-367–R-372 are all done and still hold:
- No `split(',')` reads a box's list. B-121 replaced `values.ts`'s split with `readBoxList`. The only other places that join with `', '` are text shown to the person.
- `followShown(window.visualViewport` appears only in `completion-list.ts` (signature `completion-list-follow`).
- `REPLICA_TEST_MS` is the one replica wait.

The backlog was read first. B-120, B-122 and B-123 are not reported again.

#### R-373 Two functions of the clock turn a date and a wall-clock time into an instant, and they disagree where midnight happens twice: `dayStartIn` takes the later midnight, `zonedInstant(date, '00:00')` the earlier
- **Severity:** debt (priority 1 and 5). [DATA-49] says gaps and overlaps are handled "in one function of the clock". There are two, each with its own rule for gaps and overlaps.
- **Evidence:**
  - `dayStartIn` is in `packages/core/src/clock.ts:43-52`. It makes two offset guesses, prefers `second`, and in a gap returns `Math.max(first, second)`.
  - `zonedInstant` is at `clock.ts:61-70`. It uses the offsets a day before and a day after, takes the earlier of two instants that both show the time, and moves a time in a gap forward.
  - A probe (`npx tsx` from the scratchpad, outside the repo) compared `dayStartIn(d, z)` with `zonedInstant(d, '00:00', z)`:
    - It covered every zone `Intl` lists, every day from 1990 to 2030: 6,272,508 pairs.
    - **69 disagree**, for example:
      - `Asia/Amman 1995-09-15`: `dayStartIn` 22:00Z, `zonedInstant` 21:00Z;
      - `Africa/Tunis 1990-09-30`;
      - `Antarctica/Casey 2023-03-09`: 16:00Z against 13:00Z.
    - All 69 are days whose midnight happens twice.
    - None disagree from 2024 to 2030 under this ICU, but a zone can adopt a midnight fall-back at any tzdata release.
  - `dayStartIn` is the one that is wrong. `localIsoDate('1995-09-14T21:30:00.000Z', 'Asia/Amman')` is `1995-09-15`, yet `dayStartIn('1995-09-15')` is 22:00Z. So an instant `localIsoDate` assigns to a day falls before that day's start. Filters (`dayStart` in `CompileContext`) and `now`'s comparisons (ADR 200 decisions 11 and 55) would put that hour on the wrong day.
- **Canonical approach:**
  - `zonedInstant` is the one function: it carries [DATA-49]'s rule and is tested for gaps and overlaps.
  - `dayStartIn(date, z)` becomes `zonedInstant(date, '00:00', z)`. Its comment on skipped midnights already matches `zonedInstant`'s forward move.
  - The shared `wallClock` and `offset` stay as they are.
- **Guard:**
  - A unit test that fails on `1e8e17d`: `dayStartIn` equals `zonedInstant(…, '00:00', …)` and agrees with `localIsoDate` at its edges, on the zones and days above (Amman 1995-09-15, Casey 2023-03-09) and on a spring-forward midnight.
  - Better: a property test over `Intl.supportedValuesOf('timeZone')` and one transition day per zone, so the equality is held, not just sampled.
- **Status:** done: `dayStartIn` is `zonedInstant(date, '00:00')`; the review's midnights and a property test over every zone (`clock.test.ts`)

#### R-374 ADR 201's once-only rewrite is keyed on one account-wide flag, but `maintenance()` runs at start-up before the first sync; the ADR doesn't say whether an account with nothing to rewrite writes the flag, and either way a device that joins can stop the rewrite for views it hasn't received yet
- **Severity:** debt, ★ before unit 2 builds it (priority 5; CLAUDE.md rule 5, raised with the owner before any code). Its races section states only two races. This is a third, and it hides Due and Deadline on old views: display only, but exactly what the rewrite exists to prevent.
- **Evidence:**
  - ADR 201 decision 2 (`docs/adr/201-date-chips-you-choose.md:17`): "`maintenance()` rewrites once every view whose chips are chosen … and in the same step a synced setting row `chips_dates_added` = yes. With that row present it never runs again."
  - `maintenance()` runs on every start, whatever the sync state: `apps/app/src/changes.ts:57` (`start` posts "Repair the account") and `:49` (after each change).
  - A device that has just joined (*Join*, [UI-23]), a new browser, or an erased-and-rejoined phone runs that pass on an empty or partial database. Two outcomes are possible:
    - **(a) The flag is written even when nothing is rewritten.** The new device writes `chips_dates_added` before the old views arrive. An upgraded device that has not yet run the rewrite (it was offline, or opens the app after the new one) syncs the flag and skips. Every chosen list then loses Due and Deadline for good.
    - **(b) The flag is written only alongside a rewrite.** A device in the middle of its first sync rewrites the views it already holds and writes the flag. Views that arrive after it are never rewritten.
  - `seedNewAccount` (§4 rule 4) is not mentioned either. A new account's first pass meets case (a) with no views at all.
- **Canonical approach:** amend ADR 201 before unit 2, with the owner (Q1 below). Two shapes keep "rewrite once" without an account-wide order dependency:
  - **A marker per view:** `chips_dates_added:<viewId>`, one value per row, §4 rule 2.
    - The rewrite runs for each view with chosen chips that has no marker, and writes the marker in the same step.
    - A view the new build creates or edits writes its marker with it. A view that arrives later, from any device, is rewritten when it arrives.
    - Its races are the two ADR 201 already states, per view.
  - **The flag written only by a device that has finished a sync with the relay** (Evolu's first sync completed), never on a device that has never synced. This is narrower, needs a "first sync done" signal core doesn't have, and still has case (b) for a device whose relay is down.
  - Recommendation: the marker per view.
- **Guard:**
  - Two-replica tests on the sync harness (§4 rule 10, lesson 11). One: a device joins with an empty database, runs `maintenance()`, then receives an old chosen list; the list ends up with both dates. Two: the flag or marker arrives before the views.
  - The second-start test (`apps/app/src/state/second-start.test.ts`) extended to a joined device's first start.
- **Status:** done (design): the owner chose a mark per view, 2026-11-08; ADR 201 decision 2 rewritten; built with unit 2

#### R-375 A time's form is checked three times, with three wordings: `taskFieldProblem`'s do time, `validatePatch`'s `timeProblem` and `dateGroupProblems`; the last two show the person a column name ("due_time needs a time (HH:MM).")
- **Severity:** minor (priority 1 and 4: names that disagree across layers, a repeated literal).
- **Evidence:**
  - `packages/core/src/tasks.ts:55-56`: `do_time` → "The do time needs ${literalProblem('time', v)}."
  - `tasks.ts:79-80`: `timeProblem` → `${field} needs ${literalProblem('time', v)}.`, so "due_time needs a time (HH:MM)." Its comment says it is "worded as the do time's ([DATA-10])", but it isn't.
  - `packages/core/src/date-group.ts:97`: `${g.time} needs a time (HH:MM).`, a literal rather than `literalProblem('time', …)`. Its "needs its date" and "needs its zone" a line later use the word (`The ${word} time …`).
  - `packages/core/src/operations/import-checks.test.ts:58` pins the column-name wording ("Task “Plan trip”: due_time needs a time (HH:MM).") next to `:57`'s "The do time needs a time (HH:MM)."
- **Canonical approach:**
  - `taskFieldProblem` already is "the one check of each field, for every write and for an import". Extend it to `TimeField`: one case for `do_time`, `due_time` and `deadline_time`, worded "The ${word} time needs ${literalProblem('time', v)}.".
  - `validatePatch` then calls only `taskFieldProblem`, and `timeProblem` goes.
  - `dateGroupProblems` leaves the form to it for every group, as it already does for the do time (`date-group.ts:97`'s `: []`), and keeps only the date and zone checks.
- **Guard:**
  - The import test's expected text for `due_time` and `deadline_time` changed to the word form.
  - A case in `tasks.test.ts` for a patch with a bad `due_time`.
- **Status:** done: `taskFieldProblem` checks every time's form, worded by its date ("The due time needs a time (HH:MM)."); `timeProblem` gone; `dateGroupProblems` keeps only the date and zone checks

#### R-376 The `date-group-write` signature catches only `due_zone:`, `due_at:`, `deadline_zone:` and `deadline_at:` keys; a write of `due_date:` or `due_time:` beside the group writer passes, and `DateGroup`'s brand is required by nothing
- **Severity:** debt (priority 4; lesson 8, a guard built for one form). §4 rule 6 names `date-group-write` as the guard of "each date group … its one writer, `dateGroup`". A date written alone leaves a stale instant, which reads as no time ([DATA-50]). That is the old-build bug ADR 200 decision 6 accepts from other builds, not from this one.
- **Evidence:**
  - The pattern, in `scripts/arch/signatures.ts:276-280`: `/\b(?:due|deadline)_(?:zone|at)\s*:(?!\s*(?:string|IsoDate)\b)/`. It doesn't see:
    - `tx.update('task', id, { due_date: d })`;
    - `{ due_time: t }`;
    - `{ do_date, do_time }` written apart;
    - a computed key (`[g.at]: …`, `out[g.zone] = …`, the forms `date-group.ts` itself uses).
  - The signature's test (`scripts/arch/signatures.test.ts:32`) catches only `{ due_date: d, due_at: at }`, a form that carries an `_at` key.
  - `Tx` writes "the group as given" (`packages/core/src/tx.ts:30-39`, `COLUMN_GROUPS`). So a write naming `due_date` alone writes just that column.
  - `DateGroup<F>` (`packages/core/src/date-group.ts:7-9`) is branded "made only by `dateGroup`". Nothing takes a `DateGroup`: `tx.update` and `tx.insert` take `Row`, and the two callers spread it into a `Row` (`tasks.ts:200`, `:224`; `repairs/instants.ts:33`). The brand is an abstraction with no user (priority 4).
  - Every writer today is correct: `git grep "update('task'\|insert('task'"` shows the date columns only in `createTaskTx`, `updateTasksTx` and `repairInstants`, all through the writer. The gap is in the guard, not in the code.
- **Canonical approach:** let the type or `Tx` see a part of a group, rather than a regex. Two options:
  - **A check in `Tx`,** derived from `DATE_GROUPS`, beside `COLUMN_GROUPS`: an update of `task` that names any column of a date group names all of them. The check is exempt for `revert` and `reapply`, which already write a group whole by `COLUMN_GROUPS`, and for an import's insert of a whole row. This is ADR 157's kind of refusal.
  - **Or the type:** `tx.update('task', …)`'s values typed so that date columns come only from a `DateGroup`, which then has its first user.
  - Either way, drop the brand if nothing requires it.
  - If the regex stays, widen it to every group column that is written: `(?:do|due|deadline)_(?:time|zone|at)` and the computed-key forms. Lesson 8 asks for the forms listed first.
- **Guard:** the `Tx` check's own unit test (a `due_date` written alone is refused), or a type test (`// @ts-expect-error` on a bare `due_date` in a task update).
- **Status:** done: `Tx` refuses a write naming part of a date group (`refusePartialDateGroup`, from `DATE_GROUPS`; its test in `tx.test.ts`); the brand dropped

#### R-377 Unit 1 is recorded done and deploys now (ADR 202), but two items of its build order are neither built nor moved to a later unit: the local day of a fixed time ([DATA-48]) and the two-replica test of two disagreeing tz functions
- **Severity:** debt (priority 5; lesson 13, work left without a home).
- **Evidence:**
  - ADR 200's build order, unit 1 (`docs/adr/200-times-recurrence-and-notifications.md:182`): "the local day; gaps and overlaps; … two-replica tests (a date written alone as an old build would; **two disagreeing tz functions**)".
  - `docs/progress.md:13` says "Unit 1 done (1a–1c)", and `:24` still lists "the local day" in unit 1.
  - `:25` gives unit 1's leftovers homes in units 4 and 7, but not these two.
  - [DATA-48] is in no spec file (`grep DATA-48 docs/spec` finds nothing).
  - No core function names a timed value's local day (decision 4: "One core function names a timed value's local day"). `localIsoDate` exists, but nothing applies it to `due_at` or `deadline_at`.
  - `tests/sync/date-groups.test.ts` has four tests (`:31`, `:44`, `:57`, `:70`). None runs two replicas with different `zonedInstant` answers.
  - ADR 202 (`docs/adr/202-phase-6-delivered-unit-by-unit.md`, Consequences) deploys unit 1 "now". The repair is the part that writes on the owner's real database, and the disagreeing-tz test is the one about it: two devices whose ICU gives different instants for the same group.
- **Canonical approach:**
  - Either build both in a unit 1d before the deploy, or move each to a named unit in `docs/progress.md:25` (the local day naturally goes with unit 2, its first reader) and in ADR 200's build order.
  - The disagreeing-tz test fits unit 1's repair. Two replicas, one with a stub `zonedInstant` an hour off. Each sets or repairs the same group. Both converge on one whole group whose instant fits, and the repair never runs twice.
- **Guard:** none beyond the reviewer. The build order is prose, and this finding is the check that each listed item has a commit or a named home.
- **Status:** done: the two-replica test of two disagreeing zone rules added (`tests/sync/date-groups.test.ts`); the local day ([DATA-48]) moved to unit 2, its first readers, in ADR 200's build order and `docs/progress.md`

#### R-378 "The repair's case" and the instant's fit window are each written in more than one place: `keptGroupOf`, `repairInstants`' JS filter and its SQL pre-filter; the window as `-14 * HOUR` / `12 * HOUR` in the clock and `-50400 AND 43200` in `tasks_v`
- **Severity:** minor (priority 1 and 4: magic numbers, a predicate copied).
- **Evidence:**
  - "A fixed time whose instant is missing or unreadable" is written three times:
    - `packages/core/src/date-group.ts:57`: `isTimeOfDay(time) && typeof zone === 'string' && zone !== '' && !isInstant(row[g.at])`, the edit keeps it;
    - `packages/core/src/repairs/instants.ts:32`: `isIsoDate(date) && isTimeOfDay(time) && isKnownZone(zone) && !isInstant(row[g.at])`, the repair fills it;
    - `instants.ts:27`, in SQL: `${g.time} IS NOT NULL AND NOT ${isInstantSql(g.at)}`.
  - The keep and the fill differ on purpose: the edit keeps an unknown zone, the repair needs a known one. But the shared core, "time readable, zone present, instant not an instant", has no name. A change to one (for example a zone's form) has to be found in the others.
  - `instants.ts:14-17` derives `FIXED` from `DATE_GROUPS` again; `date-group.ts` asks `'at' in g` in four places.
  - The fit window:
    - `packages/core/src/clock.ts:83-86`: `-14 * (HOUR_MS / 1000)` and `12 * (HOUR_MS / 1000)`;
    - `packages/core/src/tasks-view.ts:56`: `BETWEEN -50400 AND 43200`, literals.
    - The property test at `date-groups-view.test.ts:74` holds them together, but the numbers are written twice.
- **Canonical approach:**
  - `date-group.ts` exports `missingInstant(field, row)`, the shared core: date readable, time readable, zone non-empty text, at not an instant. `keptGroupOf` uses it alone. `repairInstants` uses it and adds `isKnownZone`.
  - `FIXED_FIELDS` (the groups with `at`) is exported once from `date-group.ts`, or from filter beside `DATE_GROUPS`.
  - The clock exports `FIT_BEFORE_S` and `FIT_AFTER_S`, and `storedInstantSql` interpolates them.
- **Guard:** the existing property test, once the SQL takes the clock's constants. No signature is worth it for two files.
- **Status:** done: `missingInstant` and `FIXED_FIELDS` in `date-group.ts`, used by the edit and the repair; the fit window `FIT_BEFORE_S`/`FIT_AFTER_S` in the clock, read by `tasks_v`

#### R-379 The tests that hold core's reader of a group to `tasks_v`'s vary only the instant, and the reader tests cover the due group only, by hand
- **Severity:** minor (priority 6; lesson 6, "per value, not per table"; CLAUDE.md rule 4, lists derived from the catalogue).
- **Evidence:**
  - The property test claims that `ownGroupOf` agrees with `tasks_v` (`packages/core/src/date-groups-view.test.ts:72-91`, review F3 of cf0290b). It varies:
    - `due_at` (shifts and junk);
    - `date`, over four valid dates;
    - `time`, over four valid times.
  - `due_zone` is always `Europe/Stockholm`. So the two readers are never compared on:
    - a time that isn't `HH:MM` (JS `isTimeOfDay`, `packages/filter/src/literals.ts:55`, a regex; SQL `isTimeSql`, `tasks-view.ts:42`, a `GLOB` with `< '24'`);
    - a date that isn't one (JS `isIsoDate`; SQL `storedDate` with its `>= '0100'`);
    - a zone that is empty, blank, or not text;
    - the deadline group or the do group.
  - The fixed cases in `:58-70` cover some of these against `tasks_v` alone, not against `ownGroupOf`.
  - `packages/core/src/stored-readers.test.ts:97-105` adds `task.due_time` and `task.due_zone` by hand. It has no entry for `deadline_time` or `deadline_zone`, and none for the do group's "a time without its date", which `dateGroupProblems` refuses at import.
- **Canonical approach:**
  - The property test draws the field from `DATE_FIELDS`, and the time, date and zone from generators that include near misses (`'24:00'`, `'9:30'`, `'2026-02-30'`, `''`, `' '`, a number).
  - The stored-reader entries are built from `DATE_GROUPS`: one per group column a check refuses.
- **Guard:** the tests themselves, derived from the catalogue so that a new group is covered when it is added.
- **Status:** done: the property test compares `ownGroupOf` with `tasks_v`'s `__own` columns for every date group, near misses in each column; the reader entries built from `DATE_GROUPS` (deadline's too) and the do time without its date

#### R-380 What a child of a task inherits is worked out twice, as ADR 158 intends, but the JS copy reads a date as stored while `tasks_v` reads it through `storedDate`; an unreadable own date stops one walk and not the other
- **Severity:** minor (priority 1). The range rewrote `tasks_v`'s inheritance of dates (whole groups on both walks) and left its JS mirror and the test that "holds the two equal" on valid data only.
- **Evidence:**
  - `packages/core/src/query.ts:153` reads `due_date` and `deadline` raw (`SELECT …, ${INHERITABLE_FIELDS.join(', ')} FROM task`).
  - `packages/core/src/inherited-under.ts:39` takes any non-null as an own value (`t[f] == null ? [] : …`).
  - `tasks_v` reads an own date through `storedDate` (`packages/core/src/tasks-view.ts:40-41`, `ownBuiltin` at `:66`). An unreadable date (`'2026-11-31'`, `'soon'`, as sync can leave it) reads as none there, so the walk takes the grandparent's.
  - So for a parent holding `due_date = 'soon'`, `tasks_v` shows a new child the grandparent's due date, while `inheritedUnder` passes `'soon'` to the inverter (`packages/filter/src/invert.ts:233`, `:249`). The drop and new-task plans then judge a value the list never shows.
  - The test (`packages/core/src/inherited-under.test.ts:10-46`) writes only valid dates, and its `FIELDS` list is written by hand (`:37`).
  - Times need no mirror here: ADR 200 decision 11 makes a view that names `now` non-invertible, and a day comparison uses the date alone.
- **Canonical approach:**
  - `inheritedUnderOf` reads each inherited built-in's own value through the reader `tasks_v` uses: for a date, `isIsoDate` (the same rule as `storedDate`, already held equal by the date tests).
  - Better: `loadSchema`'s scan selects `storedDate(...) AS due_date` and so on, so the scan and the view share the SQL.
  - The test adds an unreadable parent date, and derives `FIELDS` from `INHERITABLE_FIELDS` plus the inherited properties.
- **Guard:** the extended `inherited-under.test.ts` case, which fails on `1e8e17d`.
- **Status:** done: `inheritedUnderOf` reads an own date as `tasks_v` does (`isIsoDate`); its test adds unreadable dates and derives its fields from `INHERITABLE_FIELDS`

#### R-381 *Export all data* went over the sweep's 200 ms on the phone once (224 ms), and the range made every exported task row carry ten more columns; its margin at 10,000 tasks is now thin
- **Severity:** minor (ADR 186 decision 4: a command over is a finding). The rerun passed, and the failing run shared the Mac with another session's build, so the step over may be load. But the range adds measurable work to the step.
- **Evidence:**
  - `exportData` (`packages/core/src/export.ts:33-40`) does a `SELECT *` per table. It then maps each row through `Object.entries(…).filter(…)` on the main thread. The app then runs `JSON.stringify(file, null, 2)` (`apps/app/src/state/commands.ts:152`) before the download.
  - 1a5159a appended ten `task` columns (`packages/storage/src/schema.ts:39-50`), nearly always null.
  - A probe in Node (V8, this Mac, outside the repo) shaped 10,000 task rows of 24 columns against 34:
    - the map went from 15–16 ms to 22–23 ms;
    - the stringify from 7–10 ms to 11–12 ms;
    - the file from 7.1 MB to 10.2 MB (+43%).
  - That is about 10–15 ms more on a fast desktop, several times that on the phone arrangement's slower CPU, against a step that was already near 200 ms.
- **Canonical approach:**
  - First, measure, without changing behaviour: three runs of the phone arrangement for `data.export` alone, on an idle machine (`--project sweep-phone`, `--grep`), at `1e8e17d` and at `346ca73`.
  - If the export's longest task is consistently above about 180 ms, two options:
    - give the main thread back between tables (`exportData` already loops per table), and between the map and the stringify;
    - or drop the export's indentation (`null, 2`), which [EXP-01] doesn't ask for. That cuts the file and the stringify. It is the owner's call, since the file's look changes: Q2 below.
  - Recurrence's columns (unit 7) will add more.
- **Guard:** the sweep itself. It already times this step unexcused on both arrangements.
- **Status:** done otherwise (the owner, 2026-11-08): one line saved about 10 ms of a 187–233 ms step and cost a readable file, so the export is indented again; the sweep gives Export its own limit, 400 ms, by name with its reason (`OWN_LONGEST_TASK_MS`), as 24 ms over 200 on a phone simulated 4 times slower is felt by no one, and 400 still fails a tenfold regression. B-124 dropped

## Open questions for the owner

- **Q1 (R-374), answered 2026-11-08: a marker per view** (ADR 201 decision 2 rewritten). ADR 201's once-only rewrite: should the flag become a marker per view (`chips_dates_added:<viewId>`, written with any view the new build creates or edits), so that a device that joins, or views that sync in late, can't skip the rewrite? Or should ADR 201 say how a device with nothing to rewrite behaves, with that race accepted?
- **Q2 (R-381), answered 2026-11-08: no indentation**, if an idle measurement confirms the margin; **reversed by the owner the same day**: one line saved about 10 ms and cost a readable file, so the export stays indented and Export has its own limit in the sweep (R-381's status). If the export's main-thread time is confirmed at the margin, may the export file be written without indentation (smaller, faster to write, still the same JSON), or should it stay indented and the work be split instead?
