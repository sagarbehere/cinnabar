# Scoped review, 2026-11-23, the second (ADR 170)

Reviewed up to: `b3490460`
Sweep: passed (`npm run perf:sweep` alone on `8c2208d7`, desktop 13.0 min and phone 13.0 min: no command over the sweep's limits; over the job ceilings only the excused bulk writes, B-101)

Range: `dd61b806..b3490460`, docs included. The product commits are:
- **The fixes for the first 2026-11-23 report (R-523–R-527):** 3886eaa, 8575055, 4da75cd.
- **ADR 225 (the morning summary is Today's list):** ea1e4c4, 02c0c24.
- **ADR 226 (User Timing, one recorder per job, the inspectable TestFlight web view):** d8f2833, 7f2fbb3.
- **ADR 227 and [FILT-29] (one case rule):** 35b6edb, 4b141ee.
- **[FILT-30] (another app's words, "Did you mean"):** 5f39a5a, c08b595, 89e8fd0.
- **The Builder offers every built-in field; the filter review's item 1y (g):** a3ee788.
- **Docs only, read as context:** 4a455ff, 4f7620f, b349046 (B-191, B-192, progress, the deploy log).

The concepts reviewed, each searched across the repo:
- **The case rule.** The grammar's literals and `FieldName`; `asTyped`, `resolveLiteral`'s status, `minutesOf`. Also the text folding in both evaluators (`foldsCase`, `foldedTextSql`, `foldedTextLeaf`), `invert.ts` (it asks `evaluateFilter`, so it folds too), the quick filter, `completion.ts`, and `KEYWORDS`/`keyProblem`.
  - No text-level reading of the language's words was found outside `packages/filter`.
  - `word()`'s parse-back was checked by running it on `Open`, `IN`, `Not`, `No`, `Id:x`, `NOW`, `Today+2W`, `Last` and `P1` as a title's value. Each formatted text parsed back to the same value.
- **[FILT-30].** `hints.ts` (`unknownNameHint`, `syntaxHint`, `nearestField`) and `parse.ts`'s two callers. Each of the spec's eight hints was run once. Each fires at the error's position. No second edit-distance or "Did you mean" was found.
- **The Builder's field list.** `BUILDER_FIELDS`/`inBuilder` are gone (no reference is left). Also `filterFields`, `newCondition`/`setField`, `opsFor`, `opLabel`, `ConditionRow.vue`'s placeholders, and Help's new rows.
- **ADR 225.**
  - The planner: `todayMornings`, `rowsByDay`, `morningContext`, `summaryOf`/`summaryItem`, `morningsOf` and `planReminders`.
  - The click on a reminder: `readClick`, `clickOutcome`/`todayProblemOutcome`, `clickListener` and `editView`.
  - The switch: `MORNING_SUMMARY`, `morningSwitch`, `NotificationSettings.vue` and the two commands.
  - The diagnostic log: `planDetail`/`planWords`.
  - Every `opens.kind` reader.
- **ADR 226.** `jobMeasure` (listeners, `Timeline`), `measureFor`, `slowJobLogger`, `jobCosts`'s listener, the runner's one hook, `dev.ts`, the shell's `inspectable` and `iosBuildArgs`. `performance.measure` and `clearMeasures` have no other caller.
- **R-525–R-527's fixes.** `pressListeners` and its three new users, and every window `pointerup`/`pointercancel` listener left (only `press-outside.ts`'s, which R-525's status excuses with a reason). `Layout` and its readers, and the renamed job.

Read first:
- **The backlog.** B-191 and B-192 were added in the range. None was closed in it.
- **The first 2026-11-23 report's findings.** All five are marked done. Each was checked in the code.
- **The design records.** ADRs 225, 226 and 227. The spec rules [FILT-07], [FILT-26], [FILT-29], [FILT-30], [UI-21], [UI-60], [UI-105], [UI-106], [UI-108], [UI-110] and [UI-113]. Architecture §2, §3 and §7. Lessons 1, 3, 6 and 8.
- **Checks.** No suite was run (the machine was loaded). One `tsx` script was run from the scratchpad against `packages/filter`, for the round trips and hints above.

#### R-528 Help → Filter syntax's test checks its own hand-written copies of the page's intro and pitfalls, not the page: a3ee788's `updated` and `under:"Home"` are on the page but no test reads them
- **Severity:** minor (R-523's class: Help copying a catalogue by hand. [UI-60] promises that every code on the page is "checked by a test, so they can't go stale", and the header of `filter-help.ts` says "the page can't show a filter that doesn't work".)
- **Evidence:**
  - **The intro.** The intro of the *Dates* section (`packages/core/src/filter-help.ts:44-45`) lists `do`, `due`, `deadline`, `completed`, `created`, `updated` by hand. a3ee788 added `updated`.
    - Its test, "[UI-60] the date fields named in the intro exist" (`packages/core/src/filter-help.test.ts:37-43`), parses its own list: `['do', 'due', 'deadline', 'completed', 'created']`. `updated` was never added there.
    - Neither list comes from the catalogue: the date and timestamp built-ins in `BUILTIN_FIELDS` (`packages/filter/src/fields.ts`).
  - **The pitfalls.** The pitfall at `filter-help.ts:163` now reads "Put a task's title in quotes, one word too: `under:"Home"`, `under:"Home office"`" (a3ee788).
    - The test's pitfall examples are a separate hand-written list (`filter-help.test.ts:28`). It names only `under:"Home office"`.
    - The test makes only the tasks "Todo app" and "Home office" (`:12-13`). So `under:"Home"` would not even resolve there: `resolveTitle`, `packages/filter/src/parse.ts:191`.
- **Canonical:**
  - **The intro.** Write its field list from the catalogue: the aliases of the date and timestamp built-ins, as R-523 wrote the `:name` row from `NAMED_REL_DATES`.
  - **The pitfalls.** Give each note the examples it shows as data (`codes`, as a row has), with the sentence built around them. The test then iterates over the page's own data. Another option is a note-level `check` that the test reads.
  - The test makes whatever task an example needs ("Home").
- **Steps:**
  1. Make `FILTER_HELP_NOTES` entries `{ text, codes }`, or keep the text and add the codes beside it.
  2. Render them where the notes are rendered now (passed from `App.vue`, its stories in `HelpPane.story.vue` and `HelpScreen.story.vue`).
  3. Build the *Dates* intro from the catalogue.
  4. Delete both hand lists in the test, and loop over the page.
- **Spec or ADR:** none.
- **Guard:** the test built from the page's own data, and the intro from the catalogue (lesson 8).
- **Status:** done (the commit naming R-528 and R-529): the test reads the page: the Dates intro's fields from its own text, and every code in the pitfalls, each a filter that works or one the test names as none on its own (operators, property keys); a code added to either is checked.

#### R-529 The do time is now offered in the Builder, but the Builder's per-type words were not extended to it: "Do time is less than 09:00", with the placeholder "value"
- **Severity:** minor (lesson 1: a type newly reachable in the Builder, with two per-type tables beside it left as they were)
- **Evidence:**
  - a3ee788 makes `filterFields` the whole `BUILTIN_FIELDS` (`packages/ui/src/logic/editor.ts:78`). Among the fields it adds is `do_time`, `type: 'time'` (`packages/filter/src/fields.ts:200-205`).
  - `opLabel` (`packages/ui/src/logic/builder.ts:47-66`) gives dated wording only to `type === 'date' || type === 'timestamp'` (`:48`). For the do time, `lt`/`lte`/`gt`/`gte` therefore read "is less than", "is at most", "is more than" and "is at least" (`:54-57`), the words for a number.
  - `valuePlaceholder` (`packages/ui/src/components/ConditionRow.vue:26-36`) has no `time` entry. The box says "value" where every other typed field shows an example (`'1h'`, `'0'`, `'P2'`).
  - The other fields added (parent, depth, the child counts, created by, updated by) are covered by the existing `number`, `text` and `parent` entries.
- **Canonical:**
  - `opLabel` words a time of day as a moment: "is before" / "is after", with "is at or before" / "is at or after" (or the date's words without "on").
  - The placeholder table has `time: '09:00'`.
  - Both tables are keyed by `FieldType`, so a type the Builder can show has an entry.
- **Steps:**
  1. Add `time` to the dated wording in `opLabel`, or give it its own.
  2. Type `valuePlaceholder`'s table as `Partial<Record<FieldType, string>>`, and add `time`.
- **Spec or ADR:** none ([UI-21] names no operator words).
- **Guard:** a test that every type of a field `filterFields` offers has a placeholder, and that every type in `DATE_FIELDS`/`time` has dated operator words. The test is built from `BUILTIN_FIELDS`' types, not a hand list.
- **Status:** done (the same commit): `opLabel` takes a `FieldType` and words a time as a date (“is before”, “is at or after”); the value box's placeholder moved beside it to ui `logic/builder.ts`, a `Record<FieldType, string>`, so a new type doesn't compile without one (the time's: 09:00).

#### R-530 ADR 225's mornings are worked out twice: the days in `upcomingReminders` and in `planReminders`, and each morning's instant in `morningContext` and `morningOf`. A disagreement is swallowed by `?? []`
- **Severity:** minor (anything derived that could drift from what it is derived from. Today the two agree: both come from one clock, and `now` is read after `today`, so at most an eighth day differs, and that day falls outside the plan's window.)
- **Evidence:**
  - **The days.**
    - `upcomingReminders` reads Today's tasks for `morningDays(ctx.clock.today())` (`packages/core/src/reminders.ts:325`).
    - `planReminders` works its days out again from the moment, `localIsoDate(m.now, m.timeZone)` (`:251`). `morningsOf` then makes `morningDays(today)` (`:229`) and looks each one up with `mornings.days.get(day) ?? []` (`:233`).
    - A day missing from the map reads as an empty Today, and so sends no summary. No error is raised.
  - **The instant.**
    - `morningContext` (`packages/core/src/morning-summary.ts:48-51`) judges Today at `zonedInstant(day, morning, timeZone)`, under its own `arch-exception(date-group-write)`.
    - `morningOf` (`reminders.ts:201-208`) plans the notification at the same expression, under a second copy of that exception.
    - If either changes alone (a morning time per device, how a time that doesn't exist on a DST day is placed), the summary would list Today as judged at one moment and be sent at another.
- **Canonical:** one derivation of each.
  - The plan's mornings are worked out once from the plan's moment: `morningMoments(m)`, giving `{ day, at }[]`. `todayMornings` takes them, and `planReminders` uses the same list.
  - `Mornings.days` is then indexed by that list, not looked up by date. The `?? []` goes, as a missing day can't happen.
  - One `zonedInstant` call carries the one exception.
- **Steps:**
  1. Add `morningMoments` beside `morningDays` in `reminders.ts`, and pass its result to `todayMornings`.
  2. Make `Mornings`' `today` case hold an array aligned with it.
  3. Drop the second `zonedInstant` and its exception.
- **Spec or ADR:** none.
- **Guard:** the type (an aligned array, no lookup that can miss). The `date-group-write` exceptions fall by one.
- **Status:** done (the commit naming R-530): `plannedMornings` (the planner's) works out each morning's day and instant once; `upcomingReminders` hands that list to `todayMornings`, which returns each morning with its tasks, and `planReminders` reads them as given: no lookup, no `?? []`, one `arch-exception` instead of two.
