# Scoped review: 806d6ed4..826eb188

Reviewed up to: `826eb18`

- **The sweep** (ADR 186 decision 4): `npm run perf:sweep` on 826eb188, whose last product commit is b1f02616, 2026-12-02. It passed.
  - The first run, at a load of 51.2 (busy is above 7.0), failed three desktop "from the pick to the queue's idle" checks. All three were *Empty trash* (`trash.empty`) on the Trash with a deleted task selected, its undo and its redo (for example 2355 ms against 2000). The phone passed.
  - `judged-by-load` retried both on a quiet machine, and both passed: `sweep-desktop` with 157 commands, `sweep-phone` with 159. No command was over its limit, so there is no sweep finding.
  - In the quiet desktop run, the longest main-thread tasks are all excused under B-101, since each writes every task: *Empty trash* on the Trash after every task was deleted 564 ms, *Someday: yes* 547 ms, *Inbox: yes* 534 ms, *Someday: no* 531 ms. The longest that aren't excused are *Open its series* (388 ms) and *Move to…* (385 ms). The jobs over their ceilings are all excused under B-101: `task.toggleComplete`, `task.delete`, `task.somedayYes`, and the Trash set-up's `task.delete`.
- **The arch baseline** went from 3838 to 3818 (−20), all in `eslint/cinnabar/history-reference` (3755 → 3735). No file's count rose under any rule.
- **The 2026-11-29 review's findings:** R-603–R-624 are all fixed, and each fix's guard is in place: the signatures `page-wait-by-hand`, `slow-machine-stretch`, `comment-stripped-by-hand`, `gh-outside-lib`, `project-links-read`, `weekday-names`, `month-names`, `hide-time-copy` and `e2e-screen-open`. Its follow-up B-233 is still open, and its class has spread (R-626).
- **Older findings still open:**
  - R-550: half fixed; the week on the iPhone is still running.
  - R-558: half fixed; the rest is B-143.
  - R-551 and R-580: their records are stale. Both are done in effect (R-633).

**What the range touches:**
- **The click guard.** ADR 241 was superseded by ADR 242, then amended: a run of ticks leaves together; the window ends at a paint callback outside the queue, capped at 1.5 s; a swipe is judged by its touch-down; the guard watches for a week.
- **The diagnostic log, more widely.** It is now kept on the Mac too (`diagnostic_log.rs`, the shell's `os`, `DiagnosticLog` beside `WakeShell`). ADR 243 adds errors, repairs and sync lines, the start and the account, the update check, a notification click, reloads, the permission, a process WebKit ended, and the Mac's short showings. Lines that can repeat go through one rule (`repeat-hold.ts`, `held-log.ts`).
- **Tasks opened from outside the list:** the palette's pick, a reminder and *Open its series* now go through `openPicked`, placed a quarter down (ADR 238, ADR 239). The morning summary opens Today at its top.
- **The detail pane** closes when the selection empties ([UI-119]).
- **The app's words** are now US English ([UI-117]).
- **A pane row's note** wraps under its value ([UI-44]).
- **The Mac update's *Download*** now opens the Install page.
- **A leaving task keeps its place** in a list sorted by fields (`Linger.sort`, `keptSort`).
- **The Logbook is seeded flat** (ADR 245); ADR 244 is deferred (B-240).
- **The detail pane's path** now wraps.
- **A version bump** no longer needs a full run of its own (`scripts/lib/version-bump.ts`).
- **The quickstart video's pipeline** (`scripts/video/`).
- **The previous review's fixes:** Help's pages, the phone stack and its focus rule, the version comparison, the project's links, the release scripts' shared rules, the deploy flags, ADR 237's heights and pull-backs, the copy key, the page-life hide lengths, `windowWait`, `importsOf` and `codeOf`, and the weekday and month names.

## Findings

#### R-625 A page loaded hidden reads as shown throughout: the start's line says "drawn at" the person's first look, and the guard can note a late paint
- **Severity:** debt ★. 0.10.0 writes these lines on the owner's iPhone during the week, and a launch for a background wake is exactly the case "started hidden" was made for. This is confirmed by reading the code; it hasn't been run on a device, and the tests never take this path.
- **Evidence:**
  - **The owner:** `apps/app/src/page-life.ts:59-60` counts a hide only once it has been told (`thisHideMs` needs `told`). A page loaded hidden has told none, so its first showing adds `lasted = 0` (`:73-80`). The interface says so (`:27-30`: "A page loaded hidden counts from its first word of a hide"), and that is right for `job-measure.ts`, which must not count a wake's own work as hidden.
  - **The start's line:** `apps/app/src/store-start.ts:88-89` decides "started hidden" by `hiddenTotalMs() > 0`, before the paint and again at it. For a launch for a wake that is 0 both times. `afterPaint` (a double `requestAnimationFrame`) fires only when the page is first shown, perhaps hours later. Then `drawnMs = sinceLoad()`, and the line reads "Start: ready 1.2 s …; drawn at 3612.4 s". That reads as a stall. `StartTimes.drawnMs` (`packages/core/src/session-lines.ts:121-126`) says null is meant for "a launch for a wake".
  - **The click guard:** `apps/app/src/state/click-guard.ts:68-73` judges `shownThroughout` by `hiddenMs()` being unchanged between the move and the paint. A move made in a page loaded hidden (another device's change during a wake, `'elsewhere'`) is painted at the first showing with `hiddenMs()` still 0. While the guard watches, it writes "the rows moved … were painted N s after the move". 95a3384 meant to rule this out ("no late-paint line for a move made while the page was hidden").
  - **The tests** fake the hidden time (`apps/app/src/state/sync-lines.test.ts:120`: `hiddenTotalMs: () => 5_000`; `click-guard.test.ts` passes its own `hiddenMs`; `apps/app/src/state/testing.ts:231` passes `() => 0`). None of them goes through `createPageLife` over a document that starts hidden.
- **Canonical:** page-life answers "was the page shown from then until now" itself, counting a page loaded hidden as hidden until its first showing. For example, `life.shownMark()` gives a token, and `life.shownThroughout(token)` is false when the page wasn't shown at the mark or a hide was told since. `hiddenTotalMs` stays the job measure's. The start's line and the guard's late paint both ask this new question.
- **Guard:** a test of `createPageLife` over a fake document whose `visibilityState` is `'hidden'` at creation (as R-616's stuck-check tests do), with the start's line and the guard's late paint driven through it. Both fail today.
- **Status:** fixed (6061820: page-life's `mark()`, `loaded` and `shownThroughout(mark)`, a page loaded hidden not shown at its load; the start's line and the guard's late paint ask them; tests drive the real page-life over a page loaded hidden, and fail with a mark that calls it shown)

#### R-626 "Hidden since then" is tracked five ways beside page-life: B-233's class has spread
- **Severity:** debt
- **Evidence:** the question "has the page been hidden since this showing or this moment" is answered by each reader, in its own way:
  - `apps/app/src/resume-probe.ts:262-276`, a record of its own of each hide and showing (`hiddenAfter`). This is B-233.
  - `apps/app/src/stuck-reload.ts:66-81`, an `onHidden` callback that resolves the showing's `hiddenAgain`.
  - `apps/app/src/follow-showings.ts:64-74`, a `hides` counter of its own, compared before and after the probe. It was added by 249bcd2, after B-233 was filed.
  - `apps/app/src/state/click-guard.ts:68-72` and `apps/app/src/store-start.ts:88-89`, by differencing or testing `hiddenTotalMs()`. This form is wrong for a page loaded hidden (R-625).
  - The signature `hide-time-copy` (`scripts/arch/host-signatures.ts:55-60`) reads only names built on `hiddenAt`, so none of these forms trips it. Owners row 103 claims page-life as the one owner of the hide.
- **Canonical:** `page-life.ts` gives each showing a `stillShown()` (true until the next hide is told), or `hiddenAgain: Promise<number>`, for the three showing readers. It also gives R-625's `shownThroughout(mark)` for the two paint readers. The trace's, the stuck check's and the short showings' own records go. Merge B-233 into this finding.
- **Guard:** a type: `Showing` carries the answer, so a reader has no reason to listen for hides itself. Then add a signature on `onHidden(` in modules that also take `onShown` or `onShowing` (an allowed list: page-life, and the listeners that act on a hide, such as `main.ts`' flush and `App.vue`'s drafts).
- **Status:** fixed (6061820: each showing carries `hiddenAgainAt()` and `hiddenAgain`, read by the trace, the stuck check and the short showings, whose own records are gone; `hide-time-copy` also catches `hiddenTotalMs()` outside the job measure, and `hide-listener` lists who may act on a hide, its blind spots named in abe9c46; B-233 closed with it)

#### R-627 What a leaving task keeps of its place is three parallel maps through four layers
- **Severity:** debt
- **Evidence:** b1f0261 added the leaving task's sort values by copying, at every layer, the pattern the group ([UI-17]) and the time ([VIEW-20]) already used:
  - `packages/core/src/display.ts:26-32`: `OutlineItem`'s `groupValue`, `time`, `sortValues`.
  - `:47-56`: `LayoutOptions`' `lingering` set and three maps, `lingeringGroups`, `lingeringTimes`, `lingeringSort`, read at `:188` (`keptSort`), `:197`, `:334-335` and `:356`.
  - `apps/app/src/state/app-state.ts:158-169`: `LingerTimes`' `group`, `time`, `sort`.
  - `apps/app/src/state/linger.ts:195-210`: `markLeft` builds three maps and spreads three optionals.
  - `apps/app/src/state/loading.ts:94-103`: `outlineReading` builds the three maps again, from `state.lingering`.

  A fourth kept attribute would touch six places. The `matched`-only reading that b1f0261 had to add to `markLeft` (a parent's dimmed copy in another group) is the kind of rule each copy has to remember.
- **Canonical:** one `KeptPlace` (`{ group?: string | null; time?: string; sort?: readonly SortValue[] }`) in core's `display.ts`, with `placeOf(item: OutlineItem): KeptPlace` reading a drawn task's own row. `LayoutOptions.lingering` becomes a `ReadonlyMap<string, KeptPlace>`, replacing the set and the three maps. `Linger` holds `place: KeptPlace`, and `markLeft` calls `placeOf` on own rows. The layout reads one map.
- **Guard:** the type (a new kept attribute is one field of `KeptPlace` and one line of `placeOf`), and a core test: for each attribute of `KeptPlace`, a task laid out again with its kept place sits at the index it was drawn at.
- **Status:** fixed (abe9c46: core's `KeptPlace` and `keptPlaces`, read from a task's own row; one `LayoutOptions.lingering` map and one `Linger.place`; a3e0a97: each of the group, the time and the sort's values laid out again where it was drawn)

#### R-628 Writing the diagnostic log: each step paired with its detail by hand at every call site, two different `HeldLine` types, and the held steps a hand list
- **Severity:** debt
- **Evidence:**
  - **Two `HeldLine` types.** Core's `HeldLine` (`packages/core/src/session-lines.ts:55-58`) is `{ key, detail }`. The app's `HeldLine` (`apps/app/src/held-log.ts:7-11`) is `{ step, detail }`: the same name with a different shape. Every caller converts one to the other and adds the step by hand: `apps/app/src/errors.ts:36-38` (`'error'`), `apps/app/src/store-foundation.ts:105` (`'repaired'`), `apps/app/src/state/sync-status.ts:78,85` (`'connection'`).
  - **A hand list of held steps.** Only steps in `HELD_STEPS` (`packages/core/src/wake-log.ts:341`, written out as `'error'`, `'repaired'`, `'connection'`) have their held count read back (`:363`). Nothing ties that list to the steps the held writer is given, so a fourth caller with another step would show the count's tab-separated fields raw.
  - **Step and detail paired by hand.** Each other line names its step beside its maker, and catches its own failure: `void log.log('click', clickDetail(k)).catch(reportLogFailure)` and its like at `apps/app/src/state/wakes.ts:327-356` (four noters), `apps/app/src/main.ts:47,71`, `apps/app/src/store-start.ts:87,95`, `apps/app/src/state/sync.ts:81` and `apps/app/src/follow-showings.ts:77`. Nothing stops a detail being written under another step. Each optional noter also has its own wrapper (`apps/app/src/store-device.ts:110-113`: `withPlanned`, `withClickDone`, `withPermissionRead`).
- **Canonical:** core's line-makers return a whole line, `LogLine = { step, detail }`, and the held ones `{ step: HeldStep, key, detail }`, where `HeldStep` is a type and `HELD_STEPS` is derived from it. `DiagnosticLog` gets a `note(line: LogLine): void` that catches into `reportLogFailure` itself, and the held writer takes a held line. The noters and their `with*` wrappers become one `note` passed where a log is kept.
- **Guard:** the types: `log.log` and `note` take a `LogLine` that only core's makers produce (as `LogDetail` is branded today, ADR 232 decision 7), so a step can't be written with another step's detail. `HELD_STEPS` is derived from `HeldStep`, so the reader and the writer can't drift.
- **Status:** fixed (cabea6f, 8f9e64f: a `LogLine` made only in core, `logLines` pairing each step with its detail once, the trace's, the stages' and the start's whole-line makers too; core's one `HeldLine` of a `HELD_STEPS` step, the reader's set from it; the log's `note`; `log-detail-brand` holds whole lines too)

#### R-629 The version check's verdict, newer or not, lives in the log's line module, not with the updates' owner
- **Severity:** minor
- **Evidence:**
  - `updateOutcome` and `UpdateOutcome` (`packages/core/src/session-lines.ts:157-168`) decide whether the website's answer is a newer version (`isVersion`, `isNewerVersion`).
  - `apps/app/src/mac-updates.ts:58` uses that verdict for the banner as well as for the line.
  - The owner of "a new version that waits" is `packages/core/src/updates.ts` (owners row 154, which names `isNewerVersion` but not `updateOutcome`). Owners row 45 lists `updateCheckDetail` alone.
- **Canonical:** `updateOutcome` and its type move to `updates.ts`, beside `isNewerVersion`. `session-lines.ts` keeps `updateCheckDetail`, which words the outcome. Owners row 154 names `updateOutcome`.
- **Guard:** the owners row; the reviewer checks that a line module only words values.
- **Status:** fixed (6c29186: `updateOutcome` and its type in `updates.ts`, owners row 154 names it)

#### R-630 The version's copies are listed twice, and the test that holds them equal reads three of the six
- **Severity:** debt
- **Evidence:**
  - `scripts/lib/version-bump.ts:27-40` (`VERSION_LINES`) names six files and each one's own version line: `app-info.ts`, `tauri.conf.json`, `Cargo.toml`'s `[package]`, `Cargo.lock`'s `cinnabar` entry, and the two keys of `cinnabar_iOS/Info.plist` and of `project.yml`.
  - `tests/integration/tauri-config.test.ts:108-111` checks only `tauri.conf.json` and `Cargo.toml`, and for `Cargo.toml` it takes the first `version =` line in any section. `:126-128` checks `project.yml`. Nothing checks that `Cargo.lock`'s entry or `Info.plist`'s two keys (both `0.10.0` today) follow `APP_VERSION`, though `docs/runbooks.md:76` asks the release to raise them.
  - Within `version-bump.ts`, `readAppVersion` (`:47-49`) is a second regular expression for app-info's line, beside `VERSION_LINES`' own (`:29`).
- **Canonical:** `VERSION_LINES` is the list. `tauri-config.test.ts` iterates `VERSION_COPIES` and asserts that each file's own version line, as read by `VERSION_LINES`, equals `APP_VERSION`. `readAppVersion` reads through `VERSION_LINES[VERSION_SOURCE]`.
- **Guard:** that test, built from the list, so a copy the bump knows is a copy the test holds.
- **Status:** fixed (7008e5b, 2f03a16: `versionsIn` reads every copy through `VERSION_LINES`, each entry with its count of version lines, which the [UI-117] test holds; `readAppVersion` through the same list)

#### R-631 "After the next paint" is written twice in `painted.ts`
- **Severity:** minor
- **Evidence:** `packages/ui/src/logic/painted.ts:25-30` (`windowPainted`'s two nested `requestAnimationFrame` calls) and `:40-43` (`afterPaint`, added for the click guard and since used by the start's line) both state the rule "painted after the second animation frame (the first's callbacks run before its paint)".
- **Canonical:** `windowPainted` waits through `afterPaint(win)` and keeps only its own parts: the hidden-page checks and iOS's picture wait.
- **Guard:** none beyond the module: one rule, one function. The reviewer checks it.
- **Status:** fixed (6c29186: `windowPainted` waits through `afterPaint`)

#### R-632 Five test files fake the diagnostic log by hand beside `memoryWakes`
- **Severity:** minor
- **Evidence:**
  - `memoryWakes` (`apps/app/src/dev-wakes.ts:24`) is the in-memory log, and six test files use it: `click-guard`, `screens`, `sync-lines`, `showing-probe`, `diagnostics-privacy` and `error-lines`.
  - Five write their own instead: `apps/app/src/errors.test.ts:128`, `apps/app/src/follow-showings.test.ts:20`, `apps/app/src/held-log.test.ts:15`, `apps/app/src/state/reminders.test.ts:35-39` and `apps/app/src/state/wakes.test.ts:46-59`. The first three are new or rewritten in the range.
- **Canonical:** `memoryWakes`, or a `memoryLog` beside it for a log without wakes, with an `entries()` read (the `{ step, detail }` pairs the hand fakes collect) and options for what a test must control (a `started` answer, a failing write).
- **Guard:** a signature `log-fake-by-hand` (`log: async (step` in a test outside `dev-wakes.ts`), with its catch and let-through cases.
- **Status:** fixed (cabea6f: `memoryLog` is every test's log, the five fakes on it; `log-fake-by-hand`)

#### R-633 Records left by the range: a built backlog entry, three stale ones, and references on touched lines
- **Severity:** minor
- **Evidence:**
  - **B-236 is still in `docs/backlog.md`, but it was built.**
    - (c) is d4ba0e0, (a) and (b) are 9e6f785, and (d) is 88fe520 and 95a3384.
    - (e) is ADR 242's amendment decision 6, "Known limits" (`docs/adr/242-a-click-right-after-the-list-moves-is-ignored.md:42`).
    - B-238 holds what is left, the owner's decision.
    - None of these commits named B-236 as closed.
  - **B-144's last clause is no longer true.** It says "`detailOpen` may stay true with nothing selected", which e5aa021 ([UI-119]: `apps/app/src/state/panes.ts`' watch) fixed. The rest of B-144 still holds.
  - **B-106's last sentences, and R-580's "deferred to B-106", describe work since done.** They say the header and words still say "iOS" until the Mac gets these lines. 6591bb7 and ab226a3 gave the Mac the log and the header its system from the shell's `os` (`packages/core/src/wake-log.ts:459`, `systemWords`). `WAKE_WORDS.line` is shown only where the wakes are (`store-surface.ts:129`, `backgroundWakes`), and the lines that are iOS's own API keep "iOS", as R-580 allowed.
  - **R-551's status** in `docs/reviews/2026-11-25-architecture-review.md` still says the .dmg is to come. The Mac app's signed releases are published with the update notice (0.9.0, then 0.10.0 at 7cedb6f).
  - **History references on lines the range touched** (ADR 215: a touched comment loses its references):
    - `apps/app/src-tauri/src/diagnostic_log.rs:68`: "(D192)", a new line in Rust, which the lint doesn't read.
    - `apps/app/src/errors.ts:100`: "R-121".
    - `apps/app/src/page-life.ts:53`: "(D84)".
    - `packages/ui/src/logic/click-intent.ts:161`: "review F6 of b0510f9; D96".
    - `packages/ui/src/logic/screens.ts:28`: "D74", "R-279".
    - `scripts/test-impact/analysis.ts:247`: "R-90".
  - **A stale name in a comment:** `packages/core/src/maintenance.ts:35` names `repairDetail` as the log's reader of a repair's kind. The function is `repairLines` (`session-lines.ts:42`).
- **Canonical:**
  - Remove B-236, naming its commits.
  - Drop B-144's `detailOpen` clause.
  - Cut B-106's last sentences, and mark R-580 fixed (ab226a3) and R-551's .dmg part done.
  - Drop the references from those six lines, and correct the comment to `repairLines`.
- **Guard:** the reviewer: the per-commit reviewer asks whether a unit closes a backlog entry (lesson 13's file). The lint already counts the TypeScript references; Rust's are the reviewer's (`docs/architecture.md` §6).
- **Status:** fixed (6c29186: B-236 removed, B-144's and B-106's stale parts cut, R-580 and R-551's statuses, the six references, `repairLines`)
