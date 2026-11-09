# Scoped review, 2026-11-09, third (ADR 170)

Reviewed up to: `a8678d1`

**The sweep** (`perf:sweep`, ADR 186 decision 4): the author ran it on `4f2e2d4`, the range's last product commit (`a8678d1` changes only tests). It **passed**. The phone half passed on its first run. On the first run of the desktop half, one command went over: *Priority* (`task.setPriority`) on a task, with a 337 ms longest main-thread task (bar 200, Chromium slowed 4×), while other test runs held the Mac's load at about 9. The desktop half was rerun alone at a load of about 3.4 and passed whole, *Priority* included. So the sweep raises no finding.

Range: `bf7f549..a8678d1`. The product commits:
- 880ff85, 4f863f9: R-395–R-400 of the second scoped review, and their review's F1–F7.
- 59fdd7b, 8869b34: one import per module (`import-x/no-duplicates`, `prefer-inline`).
- e6216f4: R-331's flaky test. `listRowCount` and `taskTitleAt` now name their view.
- ae01aae, 4f2e2d4, a8678d1: Phase 6's unit 3, `now` in the filter language and the minute's re-query (ADR 200 decisions 11 and 13; D119, D120), plus its review passes.

The concepts reviewed, each searched across the repo:
- **`now` in a filter:**
  - The AST: `RelNow`, `HourRange`, `DayRange`, `isRelNow`, `isHourRange`, `movesWithNow`, `SQL_PARAM_NAMES`.
  - The grammar's `RelNow` and `Range`.
  - `resolveValue`, `readConditionValue` and the box.
  - The formatter's `relNow`/`range`/`LOOKS_SPECIAL`/`KEYWORDS`.
  - The validator's `rangeOk`/`relProblem`/`nowProblem`.
  - `now.ts`: `nowTests`, `spanTests`, `nowForms`, `formText`/`formSql`, `passes`/`passesSql`, `namesNow`.
  - The compiler's `nowSql` and `bindDateNames`, the evaluator's `nowLeaf`/`dateLeaf`, `dateBounds`, the inverter's `concrete`.
  - Drop rules' `ruleProblem` and `planViewRules` (relative values).
- **A filter's time:** `TimeContext.now`/`localDateTime`, `filterTime`, `schemaAt`, `loadSchema`, and every builder of a time context. Also `currentSchema` (commands), `instantOf`, `addClockMinutes`, `minuteStart`/`nextMinuteStart`.
- **The minute's re-query:**
  - `minuteMoved`, `watchMinute`, App.vue's `createMinute` wiring, `viewCounts`.
  - What reads `d.schema` reactively: `rowData`, `chipProps`, `outlineRows`, and entry.ts's `listRows` watcher.
- **The R-395–R-400 fixes:** `groupValueOf` through `shownDate`, `viewedDay`'s callers and mentions, `DayTime`/`isDay`, `drawnTimedAll` in ui's drag, `entry.ts`'s narrowing, D117/D118, ADR 203's "Where this lives" and the owner map's rows.
- **Test support:** `listRowCount`/`taskTitleAt` and all their callers; the [UI-100] perf measurement; `minute.test.ts`, `now.test.ts`, and the [FILT-13] fixture property test.

Read first:
- The backlog. It holds nothing on `now` or the minute.
- The previous report's findings. R-395–R-400 are all fixed, and the fixes hold:
  - `viewedDay` has no caller left in code.
  - `isDay` replaces the cast.
  - ui's drop line asks `drawnTimedAll`.
  - D117 and D118 are logged.
  - ADR 203 and the owner map name what was built.
- The commit reviews of ae01aae and 4f2e2d4. What they closed (F1–F4 and the notes) is not repeated here.

Checked and sound, not findings:
- The compiler and the evaluator share `nowTests`/`nowForms`, so they agree by construction. `now.test.ts` also pins the outcomes by example, across midnight and both changes of the clocks. The tests passed when run for this review.
- The empty value matches only `!=` in both (`ELSE 1`/`return c.op === 'neq'`).
- Every builder of a time context outside filter's own tests goes through `filterTime`. `TimeContext`'s required `now` and `localDateTime` make a builder without them fail to compile.
- Commands read the store's schema (`currentSchema`), which `minuteMoved` replaces each minute. So a drop's inversion and a new task's rules read the same minute as the list.
- Drop and add rules can't take `now`: `ruleProblem` asks `isRelDate`, which refuses `'now'`.
- A stored view whose `now` is out of range, or not an integer, needs repair (`nowProblem`, `isRelNow`'s integer check). `viewCounts` skips it, and `namesNow` reads it without throwing.
- `title = now` now parses `now` as a relative value and is refused, as `title = today` already was. The formatter quotes a text "now" (KEYWORDS), and the Builder's box takes a text or an option's word as typed (`boxValue`). So no stored filter changes meaning.
- The `arch:check` baseline went down (evaluate.ts 28 → 27, validate.ts 7 → 3).

#### R-401 "now truncated to the minute" is written twice: core's `minuteStart` for the chips' minute, filter's `nowMs` for filters
- **Severity:** minor (priority 1; lesson 3).
- **Evidence:**
  - `packages/filter/src/now.ts:8-11`: `MINUTE_MS = 60_000` and `nowMs = Math.floor(time.now / MINUTE_MS) * MINUTE_MS + …`. `nowInstant`, `spanTests` and, through `minuteText` (`now.ts:17`, `instant.slice(0, 16)`), every instant compared with now read it.
  - `packages/core/src/clock.ts:72-80`: its own `MINUTE_MS = 60_000` and `minuteStart = Math.floor(ms / MINUTE_MS) * MINUTE_MS`. `nextMinuteStart`, `minuteAfter` (the due chip's red minute, [UI-99]) and ui's `createMinute` (the minute that now also drives the re-query) read this one.
  - ADR 200 decision 11 makes it one rule: "`now` truncated to the minute everywhere (filters, chips, the planner)". [FILT-09] says the same: "wherever it is read".
  - The two agree today only because both are the same one-liner. Unit 5's planner is a third reader. jscpd can't see a one-line formula.
- **Canonical approach:**
  - The minute belongs to filter, the lowest layer that needs it (lesson 3: move it down). Export one `minuteStart` (with `MINUTE_MS`) from filter's `dates.ts` or `now.ts`.
  - `nowMs` uses it, and core's `minuteStart`/`nextMinuteStart` re-export it or are built on it.
  - `filterTime` could then pass `now` already truncated, but the filter must still truncate whatever context it is given.
- **Guard:** the reuse, plus one `clock.test.ts` case. For any instant, `nowInstant({ now: ms })` must equal `new Date(minuteStart(ms)).toISOString()`, and `minuteAfter(i)` must be `minuteStart` + one minute. Then a change to either side fails it.
- **Status:** fixed: one `minuteStart` (filter's `dates.ts`, with `MINUTE_MS`), which filter's `nowMs` and core's `clock.ts` (re-exported: the chips, the reactive minute) both use.

#### R-402 ADR 200 doesn't describe what unit 3 built: decision 11 lacks D120, decision 55 puts the comparisons and their parameters in core, and decision 54's column note still names `viewedDay`
- **Severity:** minor (priority 5: an accepted ADR and the spec or code disagree; R-396 and R-397 are the precedent).
- **Evidence:**
  - Decision 11 (`docs/adr/200-times-recurrence-and-notifications.md:30`) says a floating do time "is compared with a range's ends as (date, HH:MM) pairs, each end computed in the clock's zone". D120 (4f2e2d4) changed that: the span's far end moves out so it is never shorter on the clock than its hours. [FILT-23] (`docs/spec/filters.md:101`) and `now.ts:57-60` do that. Decision 11 was amended in this range to cite D119, but not D120. The delegated-decisions log names D120 against [FILT-23] only.
  - Decision 55 (`:139`) says "`T` …, `day(T)` its local day in the clock's zone, both computed in core and bound as parameters". `:151` says "The comparisons live in one function in core used by the compiler and the reference evaluator".
    - What was built is filter's `now.ts`. `nowTests` works out `day(T)`, `:localT` and the span's ends from the injected `localDateTime`.
    - Core gives only the clock's readings (`filterTime`).
    - That is the right layer, since filter's compiler can't import core. The ADR still says otherwise.
  - Decision 54's column note (`:138`) says the outline "takes `viewedDay`". 880ff85 removed `viewedDay`; groups and sorts read `shownDate` (R-395).
  - `docs:check` can't see any of these. The paths it checks exist, and the names are in prose.
- **Canonical approach:**
  - Amend decision 11 with D120's rule, cited as decision 11 already cites D119.
  - In decision 55, say the comparisons live in filter's `now.ts` (`nowTests`, `nowForms`), which the compiler and the evaluator share, with the clock's readings from core's `filterTime`.
  - In decision 54's note, replace `viewedDay` with `shownDate` (R-395).
- **Guard:** a reviewer item; the commit review's "ADR and owners map name what was built" covers it. No check can tell a decision's prose from the code.
- **Status:** fixed: decision 11 names D120 and D121; decision 55 says the comparisons and `day(T)` are worked out in filter's `now.ts` from the clock core gives (`filterTime`); decision 54's note names `shownDate`, not `viewedDay`.

#### R-403 A range object with two keys passes the validator by one key, is written by the formatter from another, and is compiled from a third: the editor shows `past 2d` while the list runs `next 3h`
- **Severity:** minor (priority 4; lesson 6, since sync and import store anything; lesson 8, since a reader written for one form).
- **Evidence:** the readers of a range's kind each test the keys in their own order, and none of them checks that the object has just one key:
  - Validator: `validate.ts:77-82` `rangeOk` accepts if *any* key is valid.
  - Formatter: `format.ts:143-144` `range` writes `nextDays`, then `pastDays`, then `nextHours`, then `pastHours`.
  - Compiler and `namesNow`: `ast.ts:53` `isHourRange`, and with it `movesWithNow`, says hours if `nextHours` or `pastHours` is present. `now.ts:54` `spanTests` then reads `'nextHours' in rel`.
  - Day ranges: `dates.ts:96` `resolveRelRange` reads `nextDays` first.
  - Run for this review against the fixture schema:

    | Stored `rel` | Problems | Text shown | `namesNow` | Compiled as |
    |---|---|---|---|---|
    | `{ nextHours: 3, pastDays: 2 }` | none | `due within past 2d` | true | the next 3 hours |
    | `{ pastDays: 2, nextHours: 0.5 }` | none | `due within past 2d` | true | the next 30 minutes, though `hoursOk` would refuse 0.5 on its own |
    | `{ nextDays: 1, pastDays: 2 }` (before this range) | none | `next 1d` | false | next 1d (consistent) |

  - The hour keys introduced the mismatch.
  - `isRelNow` (`ast.ts:51`) already requires exactly one key (`Object.keys(rel).length === 1`), so the AST's own guards disagree about how strict a stored value is read.
- **Canonical approach:**
  - One reader of a relative value's kind in `ast.ts`, for example `relKind(rel): 'named' | 'nextDays' | 'pastDays' | 'nextHours' | 'pastHours' | 'now' | 'offsetDays' | null`, taking an object only when it has exactly one key.
  - `isRelRange`, `isHourRange`, `isRelDate`, `rangeOk`, `range`, `resolveRelRange` and `spanTests` all switch on it. Then a two-key object is a validation problem (the view needs repair), as a `{ nowMinutes, x }` already is.
- **Guard:** a `validate.test.ts` case over two-key range objects (each pair of the four keys) expecting a problem. Better, a property over the `arbitraries.ts` filters with a junk key added to a `rel`: if `validateFilter` accepts it, `compileFilter(parse(format(f)))` must equal `compileFilter(f)`, so what the editor shows is what the list runs.
- **Status:** fixed: `oneKey` (ast.ts): a stored span, shift or `now` is read as one only with exactly one key, so a two-key value fails validation (the view needs repair, [PROP-12]); now.test.ts's R-403 test (it passed validation before).

#### R-404 [FILT-22] doesn't state the limits the validator enforces on `now` and on spans of hours, or that `next 0h` is refused while `next 0d` is taken
- **Severity:** minor (priority 5: the code does something the spec doesn't describe).
- **Evidence:**
  - `packages/filter/src/validate.ts:74-75`: a span of hours must be a whole number from 1 hour to ten years (`MAX_NOW_MINUTES = 10 * 366 * 24 * 60`). `:95`: `now±N` is refused past ten years ("Now can be moved by at most ten years."). The comparison operators are limited (`nowProblem`, "… is compared with now by =, !=, <, <=, > or >=").
  - `now.test.ts` pins these refusals by `[FILT-22] [FILT-17]`. But `[FILT-22]` (`docs/spec/filters.md:100`) says only "a whole number of hours or minutes either way" and names neither bound. [FILT-17] doesn't mention `now` either.
  - Spans of days take 0 (`rangeOk`: `nextDays >= 0`, so `next 0d` is today). Spans of hours refuse 0 (`next 0h`: "needs a range"). The reason is sound, since a half-open span of 0 hours is empty, but no spec line or D-number says so.
- **Canonical approach:**
  - Add one sentence to [FILT-22]: `now` may be moved by at most ten years; a span of hours is from 1 hour to ten years (`next 0h` would hold nothing, unlike `next 0d`, which is today); anything else is a validation error shown in the editor ([FILT-17]).
  - If ten years was the author's choice rather than the owner's, log it as a D-number under the delegation.
- **Guard:** the existing `now.test.ts` case, once it names a spec line that states the rule (spec:check ties the ID to it).
- **Status:** fixed: [FILT-22] states both limits (ten years; a span of 1 hour at least, `next 0h` refused, `next 0d` taken), chosen under the delegation: D121.

#### R-405 The [UI-100] perf measurement of the minute's re-query can pass with no re-query at all: nothing checks that the list was read again at the minute it times
- **Severity:** minor (priority 6; lesson 9: "its data never reached the branch").
- **Evidence:**
  - `tests/perf/browser.spec.ts:177-195`:
    1. It applies `open & due < now` after the chip tick, in the minute `redFrom`. The tasks due at the seed's most common minute (`LARGE_DUE_MINUTE`) are already `< now` then, so `listed` already counts them.
    2. It runs the clock to the next minute and times from there to the queue idle and two frames (`requeryMs`).
    3. It asserts only `listed > 0` and the two soft budgets.
  - Nothing ties the timed window to a query or to a change of rows:
    - No row count after the minute.
    - No query count (the unit test's `onStorage` way).
    - The minute it times need not add a task. Whether any task is due at `redFrom` itself depends on the seed.
  - If `minuteMoved` stopped re-reading (for example, a `namesNow` regression), `requeryMs` would fall to a few milliseconds and the test would still pass. Its sibling half, the chips, asserts `redAfter > redBefore` for exactly this reason.
  - The behaviour itself is covered elsewhere: `minute.test.ts` and `today.spec.ts` fail with the re-query taken out. So the gap is in the measurement only.
- **Canonical approach:**
  - Apply the filter before the chip tick, while the clock is still before `redFrom`. The measured minute is then the one at which the `LARGE_DUE_MINUTE` tasks join `due < now`.
  - Assert that `listRowCount(page, 'Today')` after the minute is greater than `listed` before it, as the chips half asserts more red chips. The tick and the re-query are then measured on the same minute, which is also the realistic case.
- **Guard:** the assertion itself. Taking out the `watchMinute` line in `store.ts` must make the test fail (lesson 9's check, done once while writing it).
- **Status:** fixed: the re-query's measurement is its own test, applying `open & due < now` before the minute and asserting the rows rise at it (608 → 1,455; 134 ms Chromium, 133 ms WebKit, after the two tests shared their timing).
