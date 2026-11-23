# Scoped review, 2026-11-23 (ADR 170)

Reviewed up to: `dd61b806`
Sweep: passed (`npm run perf:sweep` alone on `dd61b806`, desktop 14.2 min and phone 15.0 min: no command over the sweep's limits; over the job ceilings only the excused bulk writes, B-101)

Range: `b819ba1a..dd61b806`, docs included. The product commits are:
- **The fixes for the 2026-11-22 second report (R-519–R-522):** fa22f39.
- **ADR 208's second amendment (wakes):** 1ede575, 8968bcf, eea2497, 4655e59, 5ac4975.
- **ADR 223 and its amendment (a jump within the day; the slow jobs' lines):** 694b478, 8b6aa54, 234cb08, 9c9fb93, 045a1e1, 5f16c09.
- **ADR 222 and ADR 221 (spans and calendar words):** ccee471, a1852af, e3897b0, 05ad27a, abf51e9.
- **[FILT-28] (the silent traps):** 50b30a5, aa81c10.
- **Views are lists ([VIEW-07]):** 33f332c, 361d4b4, f11fc76.
- **Tests:** 5d8cbe8.
- **Docs only, read as context:** ADRs 220–225, B-186–B-190, progress and the deploy logs.

The concepts reviewed, each searched across the repo:
- **The filter's date words.** The stored forms and readers (`ast.ts`), `resolveRelDate`/`resolveRelRange`/`namedWeekday`/`addMonths` (`dates.ts`), the grammar, `format.ts`, `validate.ts`, `invert.ts` and `resolve.ts`'s `dateBounds`. Both evaluators go through `dateBounds` and `nowTests`: `evaluate.ts:139` and `compile.ts:202`. Also the date picker's `weekDate` (core `dates.ts`), drop rules (`drop-rules.ts:71`, `editor.ts`'s `ruleFromRow`), Help's rows, the quick filter's note, and the reserved words (`KEYWORDS`, `keyProblem`).
  - No third reading of a span or a day's name was found outside `packages/filter`, but see R-523.
  - The inverter refuses a relative range that ends before it starts (`thu..mon` on a Sunday), through its final check. Checked by running it.
- **[FILT-28].** The tag wildcard, single quotes, `# ` after an operator, and the subquery scope (`refuseShadowed`, `testing`).
- **ADR 223.**
  - The minute's turn: a jump plans and refreshes nothing else (`loading.ts`, `onJump`, `reminders.ts`).
  - The measure: `job-measure.ts`, the runner's `begin`/`end`/`timed`, the measured storage, local state and notifier, and `heardHiding`.
  - The diagnostic log's words (`wake-log.ts`: `busyDetail`, `planDetail`, `planWords`).
- **ADR 208's second amendment.** `background.rs` (`ask_if_none`, wake ids, `take`, the expiry's event), `tauri-wakes.ts`, `wakes.ts` (`waitForSync`, `handleWake`, `wakeEnded`, `clearLog`) and the 200-line limit on both sides.
- **R-519–R-522's fixes.** `pressListeners` and `dragThreshold` (`press-kind.ts`), `cancelHint`, `pressedItem`, `commandsOn` in Settings → Views, `renamesGroup`, and `createView`'s group check. R-520, R-521 and R-522 are done as their statuses say. R-519 is done for what it named; R-525 is the rest of its class.
- **[VIEW-07].** `viewShapeProblem`, the view editor's layout section, and the `Layout` type.

Read first:
- **The backlog.** B-186–B-190 were added in the range; none was closed in it.
- **The 2026-11-22 second report's findings.** All four are marked done. Each was checked in the code (see R-525 for R-519).
- **The design records.** ADRs 208 (second amendment), 221, 222, 223 and 225, and the spec rules [FILT-25]–[FILT-28], [DATA-26], [UI-59], [UI-113] and [VIEW-07]. Architecture §2, §3 and §7. Lessons 1, 3, 6 and 8.
- **Checks.** None of the suites were run (read-only, the machine loaded). Two small `tsx` scripts were run against `packages/filter`: one for R-523's round trip, one for the inverter case above.

#### R-523 ★ ADR 221's new date words were never added to the hand-written `KEYWORDS`, so an option label such as `this_year` is written out bare and no longer parses back, and a property key `this_year` or `last_month` is accepted against [DATA-26]
- **Severity:** debt ★ (a confirmed round-trip failure: a view whose filter names such an option can't be saved from its own text. Two other copies of the same catalogue are also kept by hand.)
- **Evidence:**
  - **The catalogue:** `NAMED_REL_DATES` (`packages/filter/src/ast.ts:45`) gained `start_of_year` and `end_of_year`. `NAMED_REL_RANGES` (`ast.ts:81`) gained `last_week`, `next_month`, `last_month`, `this_year`, `next_year` and `last_year`. The grammar also reads `last`/`next` + a day's name, and `A..B` between two relative dates (`grammar.peggy:123`, `:152`).
  - **The copy:** `KEYWORDS` (`packages/filter/src/fields.ts:451-482`) still lists only the forms from before ADR 221 (`start_of_week` … `this_month`, `next`, `past`). None of the new names is in it.
  - **First user of the copy, the formatter.** `format.ts:234-237`'s `word()` writes a value bare unless it is in `KEYWORDS`, `LOOKS_SPECIAL` (`:231`) matches it, or it is a day's name. Confirmed by running `formatFilter` and then `parseFilter` on a select property whose options are `last_month`, `this_year`, `start_of_year` and `fri..mon`:
    - `{stage = <option>}` formats as `stage = last_month`;
    - parsing that back gives `{"ok":false,"error":{"message":"stage doesn't take relative dates."}}`, and the same for the other three;
    - before a1852af, `start_of_year` read back as a word.

    Only `next_week` and `monday` (in `KEYWORDS`, or caught by `weekdayNamed`) were quoted and read back.
  - **Second user of the copy, the key check.** `RESERVED_NAMES` (`fields.ts:580-585`), and so `keyProblem`, is built from `KEYWORDS`. A property key `this_year`, `last_month` or `start_of_year` is accepted. [DATA-26] (`docs/spec/data-model.md:83`) says a key may not equal "a filter keyword", and each of these is one since ADR 221.
  - **The same catalogue copied by hand twice more:**
    - Help's raw-SQL row lists the `:name` parameters as text (`packages/core/src/filter-help.ts:133`). a1852af added `:start_of_year` and `:end_of_year` by hand. Its source is `SQL_PARAM_NAMES` (`ast.ts:245`, derived from `NAMED_REL_DATES`), and no test compares the two.
    - The grammar's `DayName` (`grammar.peggy:140`) writes the seven names, short and whole, a second time beside `WEEKDAY_NAMES`/`weekdayNamed` (`packages/filter/src/dates.ts:96`, `:119-125`), which `format.ts:235` asks. The round-trip arbitrary writes only the short forms (`arbitraries.ts`, through `format.ts`'s `dayText`), so a whole name the grammar spelt differently would go unseen. Today the two agree: an unconfirmed risk, not a bug.
- **Canonical:**
  - **The formatter.** `word()` decides "bare" by asking the grammar whether the text reads back as that word. This is what its doc comment says it does: "A bare word when it would parse back as the same word". For example, the generated parser's `BoxValue` start rule gives `{kind: 'word', v: s}`. That replaces the hand list and `LOOKS_SPECIAL`'s growing alternatives. If a parse per word proves too slow, derive the date part of `KEYWORDS` from the catalogue instead (`...NAMED_REL_DATES, ...NAMED_REL_RANGES`).
  - **[DATA-26]'s reserved words.** Take the date names from `NAMED_REL_DATES` and `NAMED_REL_RANGES`, never a second list.
  - **Help.** It writes its parameter list from `SQL_PARAM_NAMES`.
- **Steps:**
  1. Replace `word()`'s test with the parse-back check, or spread the two catalogues into `KEYWORDS`.
  2. Build Help's line from `SQL_PARAM_NAMES`.
  3. Add to `PROPERTIES`' awkward labels (`packages/filter/src/testing.ts:58-67`) every name in the two catalogues and one `fri..mon`. The existing round-trip property test then covers them.
  4. Check whether any account can already hold a key that is now reserved (`this_year` …). [PROP-22]'s handling of an invalid key applies. Say so in the commit.
- **Spec or ADR:** none for the formatter. [DATA-26] already says keywords are reserved, and the key check is brought to it. Name the change in the CHANGELOG, as a key that was allowed is now refused.
- **Guard:** tests built from the catalogue (lesson 8):
  - every `NAMED_REL_DATES` and `NAMED_REL_RANGES` name, and a relative `A..B`, as an option label round-trips through `formatFilter`/`parseFilter`;
  - every such name is refused by `keyProblem`;
  - Help's row names every `SQL_PARAM_NAMES` entry;
  - every `WEEKDAY_NAMES` entry and its short form, in three cases, parses to `weekdayNamed`'s number.
- **Status:** done (the commit naming R-523): `word()` asks the box grammar whether a word reads back as itself; `KEYWORDS` spreads `NAMED_REL_DATES` and `NAMED_REL_RANGES` (and `last`); Help's `:name` row is built from `NAMED_REL_DATES`; the fixture's `stage` options take every catalogue name and `fri..mon`, and tests for the round trip, `keyProblem` and every day's name in three cases.

#### R-524 Two instruments now charge each queued job with what it waited on: the dev builds' ceilings (`jobCosts`, `around`) and ADR 223's measure (`jobMeasure`, `begin`/`end`). Each wraps storage and hooks into the runner its own way
- **Severity:** debt (one job, two cost recorders: a third question about a job's cost would have two places to go, and the two already differ on what a job is)
- **Evidence:**
  - **ADR 186's ceilings:**
    - `jobCosts` (`apps/app/src/job-ceilings.ts:33-63`) counts each job's storage queries through `around` (`:44-61`);
    - `jobCeilings` (`apps/app/src/dev.ts:179-201`) wraps `storage.query` to count them (`:193-200`, with its own `arch-exception(storage-outside-core)`);
    - it is wired in `App.vue:267` through `AppOptions.aroundJob`;
    - the runner calls it at `runner.ts:70` (`o.around ? o.around(name, whole) : whole()`).
  - **ADR 223's measure:**
    - `jobMeasure` (`apps/app/src/job-measure.ts:46-85`) times each job's steps;
    - `measuredStorage` (`:88-96`) wraps `storage.query` and `storage.mutate` again, with two more `arch-exception(storage-outside-core)` lines;
    - it is wired in `store.ts:16-25`;
    - the runner calls it through a second hook, `measure.begin()`/`measure.end()` (`runner.ts:59-60`, `:75`), plus `timed` (`:121`).
  - **Where they overlap.** Both answer "what did this job wait on, by its name". `jobMeasure`'s `steps.get('the database').count` is exactly `jobCosts`'s query count. A dev build that is also iOS (the Simulator) wraps the adapter twice and runs both hooks.
  - **Where they differ.** `around` wraps the job with `after` inside it. `begin`/`end` bracket it from outside the busy timers. Each documents "work outside the queue meanwhile is charged to the job" on its own (`job-ceilings.ts:30-31`; [UI-113]).
  - **The owners.** `docs/owners.md` has two rows (`:44`, `:89`) for what is one concept: a queued job's cost.
- **Canonical:**
  - **One per-job recorder:** `jobMeasure`, the newer and richer of the two (labels, counts, times, hidden time). The runner keeps one hook. It reports every job's steps to its listeners, not only slow ones, so ADR 223's line is one listener ("showed Working…") and ADR 186's ceiling another ("the database" count over `JOB_CEILINGS.queries`, rows drawn kept as its own counter).
  - **One storage wrapper:** `measuredStorage`. `jobCeilings` becomes that listener plus the row observer.
  - `AroundJob` stays only if something other than costs needs to wrap a job. Today nothing does.
- **Steps:**
  1. Let `jobMeasure` take several listeners, each told of every job's `{ name, ms, shown, steps }`.
  2. Rebuild `jobCosts`'s query ceiling as a listener on it. Keep the two frames' wait for rows.
  3. Make the measure exist in dev builds as well as on iOS (`measureOf`, `store.ts`). Without a listener it records nothing.
  4. Drop `dev.ts`'s counted storage and the runner's `around` (or keep `around` with a reason).
  5. Merge the two owner rows.

  `runner.test.ts`'s ADR 186 and ADR 223 cases and the e2e fixture's `CEILING_LOG` check stay as they are.
- **Spec or ADR:** none. ADR 186 and ADR 223 each say what is measured, not how.
- **Guard:** the `storage-outside-core` signature's reasoned exceptions fall from three to one wrapper. A reviewer item for a fourth.
- **Status:** done (the commit naming R-524, ADR 226 decision 2): `jobMeasure` takes listeners (`JobListener`, every job begun and ended) and a `Timeline`; the slow job's line (`slowJobLogger`) and the ceilings (`jobCosts`'s `listener`, its queries `DATABASE_STEP`'s count) are listeners; `measureFor` makes the one measure where something listens; the runner's `around`, `AroundJob` and `dev.ts`'s counted storage are gone; one owner row.

#### R-525 R-519 is half fixed: the task drag's pointer and the finger's lifted row still listen on the window for their own pointer by hand, beside `pressListeners`, which was made for exactly that
- **Severity:** minor (earlier R-519; the same class, B-92's and R-357's, still with three hand-written copies)
- **Evidence:**
  - `pressListeners` (`packages/ui/src/logic/press-kind.ts:37-52`, fa22f39). Its doc comment: "A press's moves, lift and cancel on the window …, heard from the press's own pointer only (R-351, B-92's class) … `hold` starts hearing them from a press's pointer, `forget` stops." It is used by the row's press and by `createSidebarPress`.
  - `createDragPointer` (`packages/ui/src/logic/drag-pointer.ts:24-63`) writes the same piece again:
    - `ownPointer()` (`:30`);
    - three `pointer.owns(e)` guards (`:32`, `:37`, `:38`);
    - window `addEventListener` for `pointermove`/`pointerup`/`pointercancel` (`:42-44`) and their removal (`:58-61`).
  - `rowUnderFinger` (`packages/ui/src/logic/row-press.ts:78-97`, in the same file `pressListeners` moved out of):
    - `ownPointer()` (`:80`) with a `by.owns(e)` guard (`:81`);
    - `pointerup`/`pointercancel` added and removed by hand (`:86-87`, `:93-94`).
  - R-519 named only the sidebar's press, and the fix stopped there (lesson 1).
- **Canonical:** `pressListeners` for every "listen on the window for this press's pointer until it ends":
  - `createDragPointer` is `pressListeners(d.win, { pointermove: move, pointerup: () => end(true), pointercancel: () => end(false) })`, with `hold(e)` in `start` and `forget()` in `unlisten`;
  - `rowUnderFinger` passes only the two it needs. Either let `on` be a `Partial` record, or pass a no-op move.
- **Steps:**
  1. Widen `pressListeners`' `on` to the event types given.
  2. Rebuild both on it.
  3. `drag-pointer.test.ts` and `row-press.test.ts` stay unchanged: another pointer's move, lift or cancel must still leave the press alone.
- **Spec or ADR:** none.
- **Guard:** a reviewer item (jscpd doesn't see the idiom under other names). Or a signature that flags `ownPointer()` beside a window `addEventListener('pointerup'` outside `press-kind.ts`.
- **Status:** done (the commit naming R-525–R-527): `pressListeners` takes the events given and `addEventListener`'s options; `createDragPointer`, `rowUnderFinger` and, beyond the finding, `dismissOnPressOutside` (its capture listeners) built on it. `long-press.ts` and `press-outside.ts` keep `ownPointer`: they are handed events, they add no window listener of their own per press.

#### R-526 [VIEW-07] says a view is a list and promises no other layout, but core's `Layout` type still names `board` and `calendar`, and the reader casts any stored text to it
- **Severity:** minor
- **Evidence:**
  - `type Layout = 'list' | 'board' | 'calendar'` (`packages/core/src/views.ts:27`) types `View.layout` (`:35`) and the input (`:348`).
  - `decodeView` reads `layout: (r.layout as Layout | null) ?? NEW_VIEW.layout` (`:267`). A synced or imported `'gantt'` is then typed as a `Layout`.
  - `viewShapeProblem` (`packages/core/src/operations/views.ts:47-50`) refuses everything but `'list'` (361d4b4: "A view is shown as a list; this one names another layout.").
  - [VIEW-07] (`docs/spec/views.md:22`): "a later layout brings its control with it".

  So the type still says what 33f332c removed from the screen, and lets a caller branch on a `'board'` that no writer can make.
- **Canonical:**
  - `type Layout = 'list'`. A later layout widens it with its control, as [VIEW-07] says.
  - The reader keeps the text as stored but gives it a type that says so: `layout: string`, or a branded "as stored" type. Only `viewShapeProblem` asks it. This is lesson 6: the reader tolerates, the check decides.
- **Steps:**
  1. Narrow the type.
  2. Change the reader's cast to the stored type.
  3. Let the compiler find any branch on another layout. None is expected.
- **Spec or ADR:** none.
- **Guard:** the type.
- **Status:** done (the same commit): `Layout` is `'list'`; `View.layout` and `ViewInput.layout` are the stored text (`textOrNull`), which `viewShapeProblem` alone decides on.

#### R-527 *Clear*'s job is still named for the section's old heading, "Clear the background wakes", where 694b478 renamed *Copy*'s with the heading to "the diagnostics"
- **Severity:** minor (a rename applied to one of its two instances; the name is what a failure's toast and the log's busy line show)
- **Evidence:**
  - `apps/app/src/state/wakes.ts`, `createWakes`:
    - `clear` posts `'Clear the background wakes'` (eea2497);
    - `copy` posts `'Copy the diagnostics'` (renamed in 694b478 with `WAKE_WORDS.heading: 'Diagnostics'`, `packages/core/src/wake-log.ts`).
  - Both reach the person: a failure through `problemOf(error, job)` (`apps/app/src/errors.ts:71`), and a slow one through [UI-113]'s "Busy …: <job>" line.
- **Canonical:** the job names follow the section's name: "Clear the diagnostics".
- **Steps:** rename the string. No test names it.
- **Spec or ADR:** none.
- **Guard:** a reviewer item (lesson 12: a rename's every match read).
- **Status:** done (the same commit): "Clear the diagnostics".
