# Scoped review, 2026-11-01 (ADR 170)

Reviewed up to: `497f23d`

This review covers 444ae5c..497f23d: 20 commits, 15 of them not docs-only. They are:
- The full run in parallel: `fullRunSteps`' stages, `scriptSteps`, `WRITES_PROBES`, `runStages`, `stepsOf`, `withoutBrowserSteps` over stages, `fullRunOutputs().stepLog`, `eslintThreads`, Playwright's six workers on the built app, `test-results-visual/`, and the Evolu project's timeout.
- [UI-95], the wrong list's flash: `listPending`, `state.outlineView`, `showOutline`, `followList` as a module function, and TaskList's `pending`.
- The undo depth test split (`undo.test.ts` on SQLite at 200, [CMD-15] at a limit of 3 on both adapters).
- Evolu 8.24.1: `node.ts` on `@evolu/nodejs`'s driver, with `failingWrites` and `readsOnly`; the relay's packages, README and `stage.sh`; `tests/sync/relay.ts`'s debug-level failures; and the pin in `relay-settings.test.ts`.
- Test timing: the Inbox countdowns (`WATCHED`) and the chaos test's end check.
- Also in the range: P2's `PICTURE_WAIT_MS` in `windowPainted`; the icons following the text size (`--icon-scale`, `--icon-size`, `--linger-ring`); the view editor's columns; the snapshot tool reading against the upstream (`changesAgainstUpstream`); and auto-protect (`isIos`, `asksAtLaunch`).

Ids continue from [2026-10-31-scoped-review-2.md](2026-10-31-scoped-review-2.md), whose highest is R-310.

The earlier reports' findings:
- R-296 and R-300–R-310 are still open.
- The range touched code beside three of them without starting a fix, so none is half-fixed:
  - auto-protect added a second ask to `keeping.ts`'s `start`, beside R-304's unlocked `takeAskToKeep`;
  - be7aec1 changed `ViewEditor.vue`'s columns, not R-309's 720px query;
  - `app.css` gained the icon rules beside R-303's `.shown-area`.
- The range also checked against these and found nothing to report:
  - [UI-95]'s header count. `countText` falls back to `state.count` for a view with no count. While a view is pending, that is the last view's count. But for a view that needs repair the outline is shown in the same microtask, and on the phone the views screen covers the header.
  - `failingWrites`' `readsOnly` (its limits are documented, F6).
  - The relay's `invalid protocol request` capture (tested, `convergence.test.ts:52`).
  - knip's `@evolu/nodejs` ignore. It is still needed for the import by path: without it knip reports `tests/sync/relay.ts:8` as unlisted.

Outside the code: B-28 cites `node.ts`'s two `no-floating-promises` disables at `:92` and `:104`. They are now at `:98` and `:108`.

## Findings

#### R-311 Two of the three Inbox tests the countdown fix missed still check a 0.7 s countdown while it runs, and the third can't fail. A countdown long enough for a test is named five ways
- **Severity:** minor (lesson 1: fbff1bd and 630c042 fixed the tests the FLAKY line and the review named, not the class "a check made while a countdown runs". Lesson 9 for the third).
- **Evidence:**
  - The fix: `tests/e2e/inbox.spec.ts:12-16` (`WATCHED = lingerMs(3000)`: "at 0.7 s they could outlast it on a loaded machine and find the row gone"). It is given to the tests at `:21`, `:90` and `:141`.
  - Left at `LINGER` (0.7 s, `:9`), in the same file, with checks made while the countdown runs:
    - `:70` "[UI-17] the countdown pauses while the task is being edited". After the date pick it checks `.countdown`, presses Enter to rename, and checks the editor (`:77-81`). All of that must happen inside 0.7 s, or the task has left and Enter renames the next row.
    - `:120` "[UI-17] … while a text field has the focus". The pick, `.remaining` running, and `notes.click()` (`:129-132`) must also fit inside 0.7 s.
    - `:164` "[UI-42] undo during the countdown removes the new task at once". `toHaveCount(0)` with the default wait (`:176`) passes whether the undo removed the task or the 0.7 s countdown did. `:109-117` ("removes it at once") shows the form that proves it: `timeout: LINGER / 2`.
  - The full run now runs the end-to-end tests at six workers beside the unit tests, Evolu's tests and the snapshots (697557e). That is the load the fix names.
  - "A countdown long enough for what the test checks" is written five ways:
    - `WATCHED` (3 s, `inbox.spec.ts:16`);
    - `LONG_LINGER` (60 s, `complete.spec.ts:11`, "long enough that a task gone within the expect timeout left at once");
    - `lingerMs(3000)` inline (`broken-view.spec.ts:12`);
    - `lingerMs(5000)` inline (`linger-repeat.spec.ts:45`);
    - `lingerMs(1500)` twice inline (`quick-filter.spec.ts:106`, `:115`).
  - `tests/e2e/support/timing.ts` owns `lingerMs` and `pastCountdown`, but none of these lengths.
- **Canonical:** `support/timing.ts` names the countdowns by what a test does during them:
  - a watched one, for checks made while it runs (today's `WATCHED`);
  - a long one, for "it left at once" (today's `LONG_LINGER`);
  - the short `lingerMs(700)`, kept for tests that only wait for the task to leave (`flags.spec.ts`, `selection.spec.ts`).

  The two [UI-17] tests take the watched one. The [UI-42] undo test bounds its check below the countdown, as `:117` does, or takes the long one. The inline lengths become the named ones.
- **Guard:** the existing `e2e-wait-literal` signature, extended to `lingerMs(<number>)` outside `support/timing.ts`. That needs the owner's yes (rule 11). Otherwise a reviewer item: "a check made while a countdown runs uses the watched countdown".
- **Status:** done (`SHORT_LINGER`, `WATCHED_LINGER`, `LONG_LINGER` in `tests/e2e/support/timing.ts`; the two [UI-17] pause tests watched, the [UI-42] undo test bounded below the countdown, the inline lengths named; the guard a reviewer item in commit-review.md's item 7)

#### R-312 The Evolu project's timeout was doubled for every test to fit one property test that has no timeout of its own, while its sibling has one
- **Severity:** minor (priority 3: a second way to give a slow test room. B-65 and B-73 name the canonical way: "each a timeout of its own from what it does … not the default raised for all").
- **Evidence:**
  - `vitest.config.ts:31-33`: `testTimeout: 30_000 → 60_000` for the whole `evolu` project, "the property tests of [CMD-44] and [DATA-43] … took 20–33 s".
  - [CMD-44]'s property test already has its own timeout: `packages/core/src/row-edit.test.ts:18` (`PROPERTY_ON_STORAGE_MS = 90_000`), passed at `:114`. So the project's timeout never applied to it.
  - [DATA-43]'s (`packages/core/src/tasks-view.test.ts:163-193`, 300 runs on storage) has none. It is the one test the change is for. Every other test in `ON_BOTH_ADAPTERS` now takes 60 s to report a hang.
  - 68d289b handled the same pressure the canonical way: it moved the 401-write depth test to SQLite (`undo.test.ts`) rather than raising a timeout.
- **Canonical:** one exported constant for a property test on storage, from what such a test does: `PROPERTY_ON_STORAGE_MS`, moved to core's `testing.ts` (or `timing.ts`). `row-edit.test.ts` and `tasks-view.test.ts`'s [DATA-43] pass it, and so does any other `numRuns` property test on storage that comes near the project's timeout. The project goes back to 30 s.
- **Guard:** none beyond the reviewer. A signature on `testTimeout` raised in `vitest.config.ts` would be a new rule (rule 11).
- **Status:** done (`PROPERTY_ON_STORAGE_MS` in core's `testing.ts`, passed by [CMD-44]'s and [DATA-43]'s tests; the Evolu project back to 30 s)

#### R-313 [UI-95]'s half in the view, "no *Nothing here.* while pending", and its binding in `App.vue` have no test
- **Severity:** minor (§2: "Behaviour is tested end to end, looks by snapshots". The store's half is tested, the drawn half isn't).
- **Evidence:**
  - The store's half is tested: `apps/app/src/state/loading.test.ts:8` checks `listPending` and `listRows`.
  - The view's half isn't tested:
    - `packages/ui/src/components/TaskList.vue:32` (`pending`) and `:432` (`v-if="rows.length === 0 && !pending"`);
    - `apps/app/src/App.vue:369` (`:pending="store.listPending.value"`).
  - No story renders `pending` (`git grep pending packages/ui/src/stories` finds none), and no end-to-end test names [UI-95].
  - Dropping the binding brings back the "says it is empty" half of the flash the iPhone check found, and every test still passes.
- **Canonical:** a TaskList story state with `rows: []` and `pending: true`: the snapshot shows no "Nothing here." (looks by snapshots, as the component's other states are pinned). The one-line binding is wiring. An end-to-end test of it needs a held storage read (B-80's missing dev hook). If that hook is built, the same test can cover both B-80 and this.
- **Guard:** the story's snapshot.
- **Status:** done (TaskList's story "empty while its rows load": no *Nothing here.*)

#### R-314 The full run's new step runner is logic in the entry point: spawning, a once-only result, and the merge of each step's log
- **Severity:** minor (§2: "Scripts: an entry point only wires; every rule lives in a tested module beside it". 697557e moved the plan and the stage runner into tested modules, but not the step runner).
- **Evidence:**
  - `scripts/verify-commit.ts:94-112` holds three things:
    - `runStep` spawns `npm run <step>` into its own file;
    - it guards a double result (`finished`, `:98`: "a process that fails to start may report both 'error' and 'close'");
    - it writes a "didn't start" note, and the `after` callback merges each step's file into the log under a heading, then removes the file.
  - None of this is tested. The `finished` guard is a rule about Node's child-process events, and it decides a step's `ok`.
  - Before the range this was one `spawnSync` line.
  - `runStages` (`scripts/test-impact/full-run.ts`) and `stepLog` (`paths.ts`) are tested.
- **Canonical:** `runStep(step, { cwd, env, file })` and the log merge go to `full-run.ts` beside `runStages`. A test there covers two cases:
  - a command that doesn't exist gives one result, `ok: false`, with the note in its file;
  - a failing command's output reaches the log under its heading.

  `verify-commit.ts` then only wires.
- **Guard:** those tests.
- **Status:** done (`runStep` and `mergeStepLogs` in `scripts/test-impact/full-run.ts`, with tests; `verify-commit.ts` only wires)

#### R-315 `PICTURE_WAIT_MS`'s comment still says "to be confirmed" after the owner's iPhone confirmed it
- **Severity:** minor (priority 4: a comment that no longer describes the code).
- **Evidence:** `packages/ui/src/logic/timing.ts:63-64` says "150 ms, to be confirmed there". 8cc9d30's message and `docs/reviews/2026-10-31-iphone-check.md` (P2's status: "confirmed on the owner's iPhone (2026-10-31)") record that it was confirmed. [UI-83] in `docs/spec/ui.md` already states it as settled.
- **Canonical:** the comment states the measure as confirmed (two frames weren't enough, half a second was, 150 ms confirmed on the owner's iPhone, 2026-10-31).
- **Guard:** none beyond the reviewer.
- **Status:** done (the comment says confirmed)
