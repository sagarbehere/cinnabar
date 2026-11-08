# Scoped review, 2026-11-09 (ADR 170)

Reviewed up to: `a09da6a`

**The sweep** (`perf:sweep`, ADR 186 decision 4): the author ran it alone on an idle Mac.
- On `7114143` it **failed** twice. Select all at 10,000 tasks had a 902 ms main-thread task and took 2,223 ms to reach idle, and every command was about twice as slow. `0316a50`, rerun on the same idle Mac, passed.
- The cause was the device clock's zone getter. It built an `Intl.DateTimeFormat` at every read, and 2d-1's selection summary (`shownDate` over each date of each selected task) read it about 30,000 times in one Select all.
- `a4cabf9` fixed it: the zone is now read once per run of synchronous code (`oncePerRun`). `perf:sweep` on `a4cabf9` **passed** in 26.0 min, both arrangements. The longest excused step was 406 ms, the same as at `0316a50`, and Select all is no longer among the longest.
- `a09da6a` came after it and changed only a test, comments, docs and a name. The sweep's result stands for it.
- The full run (`verify:commit`) passed on `a09da6a` in 7.4 min.

Range: `0316a50..a09da6a`. The product commits are:
- a8ca409, 99a015a, bd783ee, ea1c07d: unit 2d-1, a date's time shown wherever the date is ([UI-98], [UI-11], [UI-12]; D108, D110), with B-125, and its reviews.
- d73d94a, a402329d, 78cd2e5, 87620c1: R-386–R-390 and their reviews (D109, D111).
- a4cabf9, a09da6a: the sweep's fix (`oncePerRun`) and its review.

The docs commits are the third scoped review, its statuses and progress. The delegated decisions in the range are D107–D111.

The concepts reviewed:
- A date as shown: core's `shownDate` and `ownTimeZoneElsewhere`, `viewedDay`, `localTimeOfDay` and `formatInstantTime`; ui's `paneDate`, `rowChips`' due and deadline chips, `formatDayDateTime`, `formatTimeOfDay`, `zonePlace`; the bulk pane's `Shared<ShownDate>`; `formatStatusTime` and `formatDeletedAt` (B-125).
- The editors' stored time and its zone (D110): the time box's `PickerTimeBox`, `timeBoxAtOpening` and `timeBoxZone`; the row's tints (`ownTints`, `rowOwn`'s zones); the row editor's summary line; `editTaskInRow`'s typed times.
- The row editor's preview against its write (R-386): `previewRowEdit`'s `keptTime`, `changedOwnValues`' times, and its other caller, the drop's `writeOwn` (`into-view.ts`).
- A written time (R-389): the tokenizer's `a.m.`/`p.m.`, `isTimeAlone`, `parseDateTimePhrase`, `TIME_WRITTEN`, the removed `TIME`, `MERIDIEM`, `timeBefore` and `dateBeforeTime`.
- The device's zone: `oncePerRun`, `hostZone`, `deviceClock`, and every `new Intl.DateTimeFormat` in the repo. There are three: `wallClock`'s, cached by zone; `readsAsZone`'s, cached by name; and `hostZone`'s, now once per run.
- The lint rule on core's time formatters (R-390).

R-386–R-390 are done and still hold:
- **R-386:**
  - `changedOwnValues` sends every time that differs, a cleared one as null.
  - `operations/tasks.test.ts` reads five kinds of date edit back against their preview.
  - The drop's `writeOwn` keeps an own time when a rule sets the date, and clears the group when a rule clears it (tested).
- **R-387:** the box's opening is read once into `state.picker.timeBox`, and `pickers.test.ts` keeps it across a synced change.
- **R-388:** the hint is D109's words, tested with the inherited subtask's case.
- **R-389:**
  - `TIME`, `MERIDIEM`, `timeBefore` and `dateBeforeTime` are gone, and "a time alone" is `isTimeAlone` alone.
  - The tokenizer keeps `a.m.`/`p.m.`.
  - "fri 25:00" stops the reading.
  - D111's two forms are tested.

  The guard is half there: see R-394.
- **R-390:** the joins are in ui's `format.ts`. The `no-restricted-imports` rule refuses `formatTime` and `formatInstantTime` from core everywhere else in ui and the apps. `localTimeOfDay` no longer leaves core.

A probe, not a finding: `oncePerRun` clears at the first microtask after a read. So a zone that changes between two awaits of one async command can be read differently by each half. That was already true before the change (each read was fresh). A change of zone is a new day that refreshes (ADR 073 decision 6), so nothing is left stale.

The backlog was read first. Nothing below is in it.

#### R-391 The row editor's summary line shows an own fixed time set in another zone without its zone, so it disagrees with the tint above it and misreads what Enter saves (D110)
- **Severity:** minor, before unit 2 deploys (priority 5; `docs/architecture.md` §1, a preview says what the write does). This is the case D110 was decided for.
- **Evidence:**
  - Take a task with a deadline set Fri 2 Oct 02:00 on a device in Kolkata. The viewer is in UTC.
  - Its row's tint reads "deadline Fri 2 Oct 02:00 in Kolkata" (ui `logic/quick-entry.ts:161`, from `rowOwn`'s zones).
  - The summary line under the row is built from the preview's values (`EntryField.vue:160`), through `builtinParts` (`logic/quick-entry.ts:23`). `QuickValues` holds no zone, so the line reads "Deadline Fri 2 Oct 02:00", unnamed.
  - The person types `deadline mon`. A date changed alone keeps its time and zone (Q-N, `date-group.ts`). The line says "Deadline Mon 5 Oct 02:00", but the save writes Mon 02:00 in Kolkata. The chip then shows "Sun 4 Oct 20:30".
  - With a time typed (`deadline mon 02:00`), `editTaskInRow` writes it in this device's zone (`operations/tasks.ts:368`, review F1 of 99a015a). There the unnamed line is right.
  - Separately, "in <place>" is joined by hand three times: ui `logic/quick-entry.ts:161`, `TimeBox.vue:41` and `paneDate` (`logic/format.ts`).
- **Canonical approach:**
  - The summary line names the zone exactly where the write keeps it. That is a date whose time is the task's own, kept and not typed (`keptTime`'s second branch). `rowOwn`'s zones go to `quickSummary` for those fields.
  - A time typed with the date is this device's, so it is shown unnamed.
  - One ui `format.ts` function, for example `inZone(zone)` → "in Kolkata", serves the tint, the summary line, the time box and the pane's zone line.
- **Guard:** a `quick-entry.test.ts` case over `previewRowEdit` and `quickSummary` with a Kolkata deadline, in three forms: untouched with the title changed, a date typed alone, and a date and time typed. The line names Kolkata in the first two and not in the third.
- **Status:** fixed: the row's line names the zone where the save keeps an own time (`keptZones`), not where a time is typed; one `inZone` serves the tint, the line, the time box and the pane's zone line; `quick-entry.test.ts` (ui) has the three forms.

#### R-392 A date's picker state has an optional `timeBox` that a runtime throw says is always there; the type can say it
- **Severity:** minor (priority 4: a type over a check; CLAUDE.md rule 6, no defensive checks for things that can't happen).
- **Evidence:**
  - `apps/app/src/state/app-state.ts:152`: `picker: { kind: PickerKind; property?: PropId; target: Target; timeBox?: PickerTimeBox }`.
  - `apps/app/src/state/pickers.ts:176`: `builtinDatePicker` throws "A date's picker opens with its time box (R-387)" when it is missing. The only writer is `openPicker` (`:317-322`), which always sets it for a date's kind.
  - Nothing stops a later writer of `state.picker` (another picker chain, a test helper) from leaving a date picker without its box. Then the dialog throws at render instead of failing to compile.
- **Canonical approach:**
  - `state.picker` becomes a union by kind: `{ kind: DateField; target; timeBox: PickerTimeBox } | { kind: Exclude<PickerKind, DateField>; property?; target }`.
  - `openPicker` builds the date arm with its box, and the throw at `:176` goes.
  - The refusal before the first refresh (`:317`) stays, because a schema can be missing there.
- **Guard:** the type. A date picker without `timeBox` doesn't compile.
- **Status:** fixed: the picker state is a union by kind (`OpenPickerState`): a built-in date's carries its time box, so one without doesn't compile; the throw is gone.

#### R-393 ADR 073 decision 10 was amended "by the owner's delegation" with no entry in the delegated decisions' log, and its status line doesn't record the amendment
- **Severity:** minor (process; CLAUDE.md rule 9). The owner reviews what was decided under the delegation from `docs/reviews/2026-10-20-delegated-decisions.md`. Every other amendment made under it cites a D-number, for example ADR 200 decision 8 (D108, D110) and ADRs 052, 148 and 168.
- **Evidence:**
  - `docs/adr/073-one-clock-for-today.md:23` (a09da6a): "reads the zone afresh in each run of code (once within one … amended 2026-11-09 by the owner's delegation)".
  - The log's last entry is D111, and no entry names ADR 073 or `oncePerRun`.
  - The status line (`:3`) still ends at "decision 10 added by the owner, 2026-10-20".
  - The amendment changes what an accepted decision promises. The zone was read "each time it is asked". Now within one run of code a zone change is not seen.
- **Canonical approach:** log a D112 entry with the question, the options and the pick:
  - the question: read the zone every time, or once per run;
  - the options: a per-read formatter; once per run; a zone copied on the minute's tick;
  - the pick: once per run, because the sweep measured 30,000 reads in one Select all, and a zone change is a new day that refreshes anyway.

  Then point decision 10 and the status line at D112.
- **Guard:** none beyond the reviewer item already in `docs/reviews/commit-review.md` (an ADR's status names how it was accepted).
- **Status:** fixed: D112 in the delegated decisions; ADR 073 decision 10 and its status line cite it.

#### R-394 R-389's guard is two hand-written lists of time forms, which already differ, not one list both readers read
- **Severity:** minor (priority 4; CLAUDE.md rule 4: "Lists a guard checks are derived from the catalogue, not written by hand"). R-389 asked for rows "built from the same list of forms `dates.test.ts` reads, so the two readers can't disagree".
- **Evidence:**
  - `packages/core/src/dates.test.ts:36`: `['5pm', '5 pm', '5 p.m.', '5a.m.', '5:30 pm', '17:00', 'noon']`.
  - `packages/core/src/quick-entry.test.ts:116`: `['5pm', '5 pm', '5 p.m.', '5a.m.', '9:30', '5:30 pm', 'noon']`, with expected times. Its comment says these are "the forms dates.test.ts reads".
  - The lists differ already: `17:00` is in one, `9:30` in the other. The refused forms differ too: `dates.test.ts` has `'5'`, `'midnight'`, `'25:00'`; `quick-entry.test.ts` has `'25:00'`, `'13pm'`, `'at 4'`, `'midnight'`.
  - A form added to one reader's test can pass there and never be tried in the other.
- **Canonical approach:**
  - One exported list of written forms with their times, and one of forms that aren't times, in core's testing helpers (`packages/core/src/testing.ts`, or a `time-forms.ts` beside `dates.test.ts`).
  - `dates.test.ts` reads each one through `parseDateTimeInput`/`isTimeAlone`, and `quick-entry.test.ts` reads each one after `Call fri`.
- **Guard:** the shared list itself.
- **Status:** fixed: `WRITTEN_TIMES` and `NOT_TIMES` in core's `testing.ts`, read by `dates.test.ts` and `quick-entry.test.ts`.
