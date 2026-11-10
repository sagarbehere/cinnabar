# Scoped review, 2026-11-10 (ADR 170)

Reviewed up to: `696ced9`

**The sweep** (`perf:sweep`, ADR 186 decision 4): desktop passed; the phone half went over once, Quick filter (`view.quickFilter`) on a task at 215 ms against 200 ms, with the load average about 12 from another project's processes during the 27-minute run, and passed when the phone half was run again alone at load 3. The range doesn't touch the quick filter. Not a finding: the one command over ran under three times the usual load, passed alone, and nothing in the range touches its path. The previous report treated *Priority* at 337 ms under load 9 the same way.

Range: `a8678d1..696ced9`. The product commits:
- 07f1daf, 7790aeb: the third scoped review's R-401–R-405, and a FLAKY test fixed.
- bda69f0, de2f99e, c5e4eef, e674526: Phase 6's unit 4, date property times ([PROP-27], D122–D125), with its review fixes. These are in the range as well, though they weren't named when this review was asked for, so they were reviewed too.
- 704ac70, 20ceaab, 20e56fa: unit 5, the repeat phrases and the closed rule set ([CMD-59], [DATA-52], D126–D130).
- 1f287bd, 6cc9e92: unit 6, the one writer of completions ([DATA-58], D131).
- 01ce8c5, 696ced9: unit 7a-1, a recurring task moves forward ([DATA-17], [DATA-51], [DATA-53]–[DATA-55]).

The concepts reviewed, each searched across the repo:
- **A date's group, built-in or property:** `DATE_GROUPS`, `propertyDateGroup`, `dateGroupOf`, `instantColumnOf`, `shownFieldOf`/`ShownField`, `ownTimeOf`, sort-values' readers, `inheritedUnderOf`, `plannedInstant` and the other inversion helpers, and `nowTests`' lookup.
- **A fixed time read, kept and written:** `ownGroupOf`, `missingInstant`, `keptGroupOf`, `dateGroup`, `writtenInstant`, `dateValue`, `dateValueGroup`, `keptValueGroup`, `editedDateValue`, `timedValueProblem`, `unknownZoneProblem`, `dateGroupProblems`, tasks_v's `propertyGroupSql`, and the instant repair.
- **A date property's text:** the codec's `date` writer and reader (D124), `propertyValueText`, `dateValueText`, quick entry's summary, the panes, and the old-type repair.
- **Date names and texts:** `SHORT_WEEKDAY_NAMES`, `SHORT_MONTH_NAMES`, `weekdayNamed`, `monthNamed`, `formatShortDate`/`formatDayDate`, and repeat-phrase's `dateText`, `dayName`, `monthName`, `nthText`.
- **The rule set, the phrases and the engine:** `RepeatRule`, `writeRule`/`readRule`, `inWeekOrder`/`inMonthOrder`, `parseRepeat`/`formatRepeat`, `nextOccurrence`, `daysBetween`, `monthLength`, and the RFC weekday codes and their conversions.
- **A stored repeat:** `readRecurrence`, `repeatDoneOf`, `ANCHOR_FIELD`, tasks_v's `repeat_done`, import, export and the stored-readers test.
- **Completions:**
  - Recording and writing: `setStatusesTx`, `tx.complete`/`completing`, `writeCompletionsTx`, `completionPlan`, `anchorToday`, `inTx`'s check.
  - Wiring: `StepContext`, `createContext` (`wiring.ts`), `CoreError` (`errors.ts`).
  - Reading the outcome: `ChangeSet.completions`, undo's `only` and `reapply`, `undoable`'s `label(set)`, the Complete command's toast, `applyViewToTasksTx`/`writeStatus`, and the caller list (`completion-callers.test.ts`).
- **Lists in words:** `listText` and the four hand-built lists it replaced. Also `withoutComments` (`scripts/lib/comments.ts`) and the name signatures.

Read first:
- The backlog. B-126 holds the row editor's and the bulk pane's property time, so that isn't repeated here.
- R-401–R-405. All are fixed, and the fixes hold:
  - One `minuteStart`, in filter's `dates.ts`.
  - ADR 200 decisions 11, 54 and 55 amended.
  - `oneKey` in `ast.ts`.
  - [FILT-22]'s limits (D121).
  - The re-query's measurement asserts that the rows rise.
- The commit reviews of 704ac70 through 696ced9. What they closed is not repeated here. Two of their notes are still open; R-411 covers where they are kept.

Checked and sound, not findings:
- **The COUNT arithmetic** in `completionPlan` (`done = repeat_done + 1 + skipped`, ended at `done >= count`) gives the last occurrence and none past it. The tests pin each boundary.
- **The engine** never returns `start` itself. It stops at `UNTIL` within a period's dates in ascending order. It skips a month's missing 29th–31st and a 5th weekday the month lacks, as decision 23 says. The spike agreed with rrule.js on 20,000 cases.
- **After done,** "every 2 weeks on Tue", completed on Wed 11 Nov, gives 24 Nov, as [DATA-55] says.
- **The advance** writes every own date group through `editedGroups`, so each group keeps its time and zone and its instant is written again. It writes `repeat_done` in the same update and never writes `recurrence` (E-07). A zone this device doesn't know keeps the time with no instant, as [DATA-46] says.
- **Every completion goes through the writer:**
  - The only status writes are in `completions.ts`, `repairs/statuses.ts` and the reopening in `tasks.ts`.
  - A drop completes through `writeStatus` → `completeTaskTx`.
  - The seed completes through `completeTaskTx`.
  - Undo and redo carry `completions: []`.
  - The agent app has no code yet.
- **The context:** a context can't be built without the writer (`StepContext`'s required field). The app and the seed both use `createContext`.
- **Two replicas:** both complete the same occurrence and converge on one advance with `repeat_done` 1. Decision 28's other outcomes are named for 7d.
- **Tests:** `recurring.test.ts`, `completions.test.ts`, `repeat-engine.test.ts` and `completion-callers.test.ts` passed when run for this review (54 tests).

#### R-406 `dateGroupOf` is called "the one lookup every reader of a date's time goes through", but core repeats its choice between a built-in date and a date property in three places
- **Severity:** minor (priority 1; lesson 3).
- **Evidence:**
  - The owner: `packages/filter/src/fields.ts:234-237` `dateGroupOf(field)`. It returns `DATE_GROUPS[name]` for a built-in date and `propertyDateGroup(name)` for a date property. `instantColumnOf` (`:243`) is built on it, and the inverter (`invert.ts:282,292,298`) and `now.ts:108` use it.
  - Copies in core:
    - `packages/core/src/shown-date.ts:23-28`: `shownFieldOf` makes the same choice into its own type (`ShownField`, `DateField | { property }`), and `columnsOf` turns that back into `DATE_GROUPS[f]` or `propertyDateGroup(f.property)`.
    - `packages/core/src/sort-values.ts:37-38`: `shownFieldOf(field)`, then the ternary again (`typeof d === 'string' ? DATE_GROUPS[d] : propertyDateGroup(d.property)`).
    - `packages/core/src/inherited-under.ts:47-63`: builds `atOf` by hand, `DATE_GROUPS[f].at` for built-ins and `propertyDateGroup(p.key).at` for properties. That is `instantColumnOf`'s job.
    - `sort-values.ts:15` and `:22`: `groupColumns` and `groupValueOf` read `DATE_GROUPS[field].at` inline, where they called `instantColumnOf(field)` before its signature changed.
  - The copies agree today, because each tests `isDateField(name)` and then `type === 'date' && property`. A third kind of date group, or a change in how a property's columns are named, would have to find all of them. jscpd can't see a two-way ternary.
- **Canonical approach:**
  - `dateGroupOf` is the one choice. `shownDate`, `ownTimeZoneElsewhere` and `ownTimeOf` take the field's name with its group, `{ name, ...dateGroupOf(field) }`, or the `FieldInfo` itself.
  - `ShownField` and `shownFieldOf` go.
  - `sortReader` maps each field through `dateGroupOf`.
  - `inheritedUnderOf` asks `instantColumnOf` for each inherited field, built-in or property, instead of building `atOf`.
  - `groupColumns` and `groupValueOf` call `instantColumnOf`.
- **Guard:** a signature: `propertyDateGroup(` and the `DATE_GROUPS[…] : propertyDateGroup` ternary outside filter's `fields.ts` and core's `tasks-view.ts`, the SQL projection that names the columns.
- **Status:** deferred to B-127 (affbc2e: a unit of its own on the date group code, with B-128)

#### R-407 date-group.ts reads, keeps and writes a fixed time twice, once for a task's columns and once for a date property's value, each restating the same predicates
- **Severity:** minor (priority 1).
- **Evidence:** the same rules are written for the two shapes of one group (`{date, time, zone, at}` as columns, or as a JSON object) in `packages/core/src/date-group.ts`:
  - *A fixed time reads* ([DATA-50]):
    - `ownGroupOf`, `:48`: `typeof zone === 'string' && zone !== '' && isInstant(at) && instantFits(at, date, time)`.
    - `dateValueGroup`, `:154`: the same conjunction, with `isTimeOfDay(time)` in front.
  - *Kept by an edit with its instant missing* (the repair's case):
    - `missingInstant`, `:66-71`, used by `keptGroupOf`, `:57-60`.
    - `keptValueGroup`, `:166-171`: `isTimeOfDay(o.time) && typeof o.zone === 'string' && o.zone !== '' && !isInstant(o.at)`.
  - *The instant written for a known zone*, three times:
    - `dateGroup`, `:24`: `isKnownZone(zone) ? zonedInstant(date, time, zone) : null`.
    - `writtenInstant`, `:30`: the same.
    - `dateValue`, `:139`: the same, inline.
  - D122 chose the tasks_v columns precisely so a property's group "is read like a deadline's by the same functions". SQL holds to that: `propertyGroupSql` reuses `storedInstantSql`. The TS side doesn't.
  - The pairs agree today. A change to the rule, such as decision 54's fit window or the empty-zone case, has to be made twice in TS. No test compares the two readers.
- **Canonical approach:**
  - One reader over the four parts, `fixedGroupOf({ date, time, zone, at }): OwnGroup`, and one keeper, `keptFixedGroupOf(parts)`. `ownGroupOf`/`keptGroupOf` pass the row's columns (`DATE_GROUPS[field]`) and `dateValueGroup`/`keptValueGroup` pass the object's keys.
  - `dateGroup` and `dateValue` both call `writtenInstant`.
  - `missingInstant` stays the repair's question, built on the shared parts.
- **Guard:** a property test in `date-property-times.test.ts`. For any four parts (valid and junk, from the existing arbitraries), `ownGroupOf('due_date', row-with-them)` must equal `dateValueGroup(object-with-them)`, and the kept forms must be equal too. Then a change to one side alone fails.
- **Status:** deferred to B-128 (affbc2e, with B-127)

#### R-408 The repeat phrase writes the app's "31 Dec 2026" date form itself, outside its owner, and an ISO date's parts are read by hand in four files
- **Severity:** minor (priority 1; lesson 3).
- **Evidence:**
  - `packages/core/src/repeat-phrase.ts:195`: `dateText` is `${Number(d.slice(8))} ${monthName(Number(d.slice(5, 7)))} ${d.slice(0, 4)}`. `rulePhrase`'s yearly case (`on ${rule.day} ${monthName(rule.month)}`) writes the same day-and-month form.
  - The owner of shown dates (owners.md, "Typed dates; shown dates") is `packages/ui/src/logic/format.ts`. Its `formatShortDate` (`:22-26`) writes `${d.day} ${SHORT_MONTH_NAMES[d.m - 1]}`, plus the year when it isn't the current one.
  - D128 ties the two: the canonical phrase "follows the app's own date forms" (`until 31 Dec 2026`, `every year on 3 Mar`). Unit 5 moved the month *names* down to filter for this reason (review F2 of 704ac70), but the *form* still has two writers in two layers. A change to the app's date form (say "Dec 31") would leave every repeat phrase on the old one, and the phrase is shown beside the dates (decision 40's "Repeats every Mon · from Mon 9 Nov").
  - Reading an `IsoDate`'s parts:
    - `repeat-phrase.ts:109`, `:113`, `:195` (`slice(8)`, `slice(5, 7)`).
    - `repeat-engine.ts:23` (`split('-').map(Number)`).
    - `core/dates.ts:90`.
    - ui's `format.ts:10` (`parts`).
  - Building an `IsoDate` from its parts: `repeat-engine.ts:6-7` (`pad`, `iso`), beside `core/dates.ts:6-7`'s own `pad`.
  - filter's `dates.ts` owns dates (`addDays`, `monthLength`, `daysBetween`) but has neither a reader of the parts nor a builder from them.
- **Canonical approach:**
  - filter's `dates.ts` gains `dateParts(d): { y, m, day }` and `isoDate(y, m, day)`, and the short date text the app shows, `shortDateText(d, { year })`, which ui's `formatShortDate`/`formatDayDate` and core's phrase both call: the phrase always with the year, the screens with it when it isn't the current one.
  - Each hand-read site uses `dateParts`, and the engine uses `isoDate`.
- **Guard:**
  - A signature: `.slice(5, 7)` or `.slice(8)` on a date, or `split('-').map(Number)`, outside filter's `dates.ts`.
  - One test in ui's `format.test.ts`: `formatRepeat`'s `until` text for a date in another year ends with `formatShortDate`'s text for that date. Then the two forms can't part.
- **Status:** fixed in affbc2e and 751f0eb (review F1, F4)

#### R-409 The RFC weekday code and the ISO weekday number are converted by hand in three files, and the engine restates `inWeekOrder`'s offset
- **Severity:** minor (priority 1).
- **Evidence:**
  - `repeat-rule.ts:5` documents the rule once: "index + 1 is the ISO weekday".
  - It is then written as code at:
    - `repeat-rule.ts:36-37`: `WEEKDAYS.indexOf` in `inWeekOrder`.
    - `repeat-engine.ts:8`: a local `isoWeekday`.
    - `repeat-phrase.ts:88` (`WEEKDAYS[ctx.weekStart - 1]`), `:105` (`WEEKDAYS[weekday(day) - 1]`), `:128` (`WEEKDAYS[(weekdayNamed(word) ?? 0) - 1]`, which relies on index -1 being undefined), and `:179` (`WEEKDAYS.indexOf(d)`).
  - `repeat-engine.ts:39` computes a weekday's place in the week from `WKST` (`(isoWeekday(d) - isoWeekday(rule.weekStart) + 7) % 7`). That is the `place` function inside `inWeekOrder` (`repeat-rule.ts:37`), not exported.
  - All new in this range, across the three files of one concept. The engine and the writer must agree on a week's order for "every 2 weeks on Mon and Thu" to mean the same in the phrase, the stored rule and the dates.
- **Canonical approach:** `repeat-rule.ts` exports `weekdayCode(isoDay): Weekday`, `isoDayOf(code): number` and `placeInWeek(code, weekStart): number`. `inWeekOrder` sorts by `placeInWeek`, the engine adds `placeInWeek` days to the period's first day, and the phrase reader and writer use the two conversions.
- **Guard:** a signature: `WEEKDAYS.indexOf(` or `WEEKDAYS[` outside `repeat-rule.ts` and the test generators.
- **Status:** fixed in affbc2e and 751f0eb (review F4)

#### R-410 `repeat_done` has two readers, tasks_v's SQL and core's `repeatDoneOf`, with no test holding them equal, and neither stored repeat value has a stored-readers entry
- **Severity:** minor (priority 6; lesson 6).
- **Evidence:**
  - The two readers:
    - `packages/core/src/tasks-view.ts:240`: `CASE WHEN typeof(t.repeat_done) = 'integer' AND t.repeat_done >= 0 THEN t.repeat_done ELSE 0 END`.
    - `packages/core/src/recurrence.ts:41` (`repeatDoneOf`): `Number.isSafeInteger(stored) && stored >= 0`, else 0.
  - They disagree on an integer past 2^53. SQL takes it; TS reads 0. So the pane's count (unit 8 reads tasks_v) and the writer's COUNT check would differ for such a value. That is a narrow case, but it is exactly what a client outside this app, or a corrupted sync, could store.
  - `packages/core/src/stored-readers.test.ts` (B-04, §4 rule 3) says every stored value's reader takes what sync and import store. It has no entry for `task.recurrence` or `task.repeat_done`. Both became live readers in 7a-1: completing a task reads them.
  - `recurring.test.ts:31-53` tests `readRecurrence` and `repeatDoneOf` by example. Nothing tests the SQL reader, and nothing compares the two.
- **Canonical approach:**
  - `repeatDoneOf` is the rule, since the writer counts by it.
  - The SQL reader states the same bounds: an integer from 0 to `Number.MAX_SAFE_INTEGER`.
  - Add stored-readers entries for `task.repeat_done` (negative, real, text, 2^53 + 1) and `task.recurrence` (junk JSON, `v: 2`, an RRULE another tool spelled), each read through `queryTasks` and through completing the task. These are also the entries the import checks of R-411 will name.
- **Guard:** the stored-readers entries, asserting tasks_v's `repeat_done` equals `repeatDoneOf` of the stored value.
- **Status:** fixed in affbc2e

#### R-411 Decision 33's import refusals for a repeat aren't built and aren't in the build order, and two review notes are deferred in progress.md, not the backlog
- **Severity:** minor (priority 5; lesson 13; CLAUDE.md rule 10).
- **Evidence:**
  - ADR 200 decision 33 (`docs/adr/200-times-recurrence-and-notifications.md:70`): an import refuses "a repeat the reader can't read … `repeat_done` not a non-negative integer".
    - [EXP-11] (`docs/spec/data-model.md:181`) says "its recurrence parts come with the recurrence engine". 7a-1 built the engine, and since 01ce8c5 an imported `recurrence` acts when the task is completed.
    - `importChecks.task` (`packages/core/src/operations/import-checks.ts:58`) checks neither column. `importTable` writes them as the file has them (`import.ts:117`).
    - The build order's unit 7 (`:190`, (a)–(d)) names no import work, unlike units 1 and 4.
    - The only record of it is `docs/progress.md:24` ("import's recurrence checks with unit 7").
  - The tolerant readers make it harmless today: a junk repeat is completed as a plain task, and a junk count reads 0. What is missing is the refusal decision 33 promises, and its place in the plan.
  - Review 5's notes on 6cc9e92 are deferred in `docs/progress.md:23` ("with the next touch"):
    - N1: the caller list's status form sees only a Tx named `tx.`, and its comment should name import's `upsertKnown` and undo as writers it can't see.
    - N2: `withoutComments` and regex literals.
  - Review 7 noted review 6's F4 remainder (a fixed-time anchor across a change of the clocks, untested) and recorded it nowhere.
  - 01ce8c5 touched the completion path without taking up N1. `tests/integration/completion-callers.test.ts:29` is still `/\btx\.(update|insert|upsert|upsertKnown)\(/`.
- **Canonical approach:**
  - Add the import checks to the build order, in 7c or 7d beside decision 28's tests, or build them now. The ADR's build order is where unit 7's scope is read.
  - Move N1, N2 and the DST-anchor test to `docs/backlog.md` as B-entries with their sources, and take the progress line out.
  - N1 is one regex change (`/\.(update|insert|upsert|upsertKnown)\([^;]*\bstatus\b/`) and could simply be done.
- **Guard:** the reviewer's item for rule 10 (deferred findings only in the backlog). No check can tell a deferral in prose.
- **Status:** fixed in affbc2e and 751f0eb (review F3, F5); N2 is B-129, the clock-change anchor B-130
