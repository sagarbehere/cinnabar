# Scoped review, 2026-11-04 (ADR 170)

Reviewed up to: `15c9933`

**The sweep** (`perf:sweep`, run alone at `d787abc`; its product code is the same as `15c9933`, which changes only docs): **passed** in both arrangements (desktop 125 commands, phone 116; 18.7 min). Every step over 200 ms on the main thread, or over 2 s busy, was one excused by name as writing every task (`WRITES_EVERY_TASK`, B-94/B-101):
- *Empty trash*: 498–500 ms; its undo and redo 392–409 ms.
- *Someday: yes / no / as parent*, *Inbox: yes / no / as parent*, *Mark processed*: 338–391 ms.
- *Complete*: 334 ms.
- *Delete*: 263–271 ms; its undo and redo 303–311 ms.
- Their idle times: 8.5–16.9 s (Evolu's write, B-102).

Two jobs went over their ceilings, both excused: `task.toggleComplete` at 107 queries and `task.delete` at 203. No command went over, so the sweep raises no finding of its own. On the phone, though, 12 fewer steps were timed than on 2026-11-03 (128). That drop is not expected: it is lost paths, see R-364.

Range: `b2d072b..15c9933` (29 commits). It covers:
- The fixes of R-357–R-363: `ownPointer`, the two pointer signatures, `useDraft`'s `live`, `framesPass`, the chip wording, `viewProblems`' chip check, `quotedTitle` in the drag hint, and the deploy scripts' one relay verdict.
- ADR 192: a completion lingers 2 s (`Linger` kinds, `watch`, `navigable`, `COMPLETE_LINGER_MS`, `?linger=`), and the phone's toast is now 2 s.
- B-118: `dismissOnPressOutside`'s `inside`, `inCompletionList` and `useEntryPressOutside`.
- ADR 193: the phone's view header (`ViewHeader`'s grid, `ViewSubtitle`, the header's `date`, `count` and `problem`, the new type step and `--text-bar-title`).
- The virtualizer's offset while the list is hidden (`shownOffset`).
- [UI-81]: the update check runs every time the app is shown again, and `whileShown` loses `'ifDue'`.
- ADR 194: `upToDateSince`, `formatStatusTime`, Evolu 8.27.1, and `checkWhenShown` and `checkSync` removed.
- The e2e waits after a view switch.

R-357–R-363 are fixed and still hold:
- `.pointerId` is read only in `press-kind.ts`.
- No inline double-`requestAnimationFrame` is left in `tests/e2e`.
- `ChipChooser` says "The fields set to…".
- The drag hint quotes its parent through `quotedTitle` (`apps/app/src/drag.ts:140`).
- `relayVersionCheck` takes `relayCheck`'s verdict.

ADR 194's sweep holds: no `syncedAt`, `answeredAt`, `checkSync`, `checkWhenShown`, `SYNC_TICK_MS`, "Last synced" or `'Offline'` is left in the code, spec, owners or architecture. Evolu reads *Synced* only while some route is `Complete` (`relaySyncStateToStatus`, `Shared.js:747`), so `upToDateSince`'s `Math.max` always has a value.

The backlog was read first. B-28 (unused-directive reports from the fast lints), B-102 and B-119 are not reported again.

#### R-364 The sweep decides whether to time a command's undo from the toast, and on the phone ADR 192's 2-second toast is gone before it looks: six bulk edits' undo and redo were silently left out
- **Severity:** debt. A guard now measures less than it reports, and nothing fails. The undo and redo of the slowest commands on the phone's arrangement are no longer timed, so a regression in them would pass unseen. The cause is a strong inference from the code. The loss itself is confirmed from the two runs' logs.
- **Evidence:**
  - `tests/perf/sweep.spec.ts:90-101` (`sweepOne`): it runs the command to the queue's idle, waits `DRAWING_AFTER_IDLE_MS` (500 ms, `tests/e2e/support/timing.ts:67`), reads the long tasks, and only then asks `offeredUndo`. If that returns `undefined`, `sweepOne` returns `{ command }`, which times no undo and no redo (`:96`). `offeredUndo` (`tests/e2e/support/perf.ts:84`) reads `state.toast?.undoVersion`, the toast, not the undo history.
  - The toast appears as the command's run resolves (`apps/app/src/state/commands.ts:196`, `showEvents`). The refresh and Evolu's write follow before the queue is idle (`:200`). The toast's timer (`packages/ui/src/logic/toast.ts:29`) is `TOAST_PHONE_MS` on the phone, which d09243f (ADR 192 decision 7) cut from 3 s to 2 s (`packages/ui/src/logic/timing.ts:80`). Under 4× slowdown, with 10,000 rows drawn again, the 500 ms wait and the long-task read now outlast it.
  - The logs show the loss:
    - 2026-11-03, phone, 128 steps: `its undo: Inbox: yes` 258 ms, `its undo: Mark processed` 253 ms, `its undo: Inbox: no` 253 ms. The busiest list has the undo and redo of *Someday: no / yes* and *Inbox: no / yes* at 16.7–20.2 s.
    - 2026-11-04, desktop, 125 steps (6 s toast): those undo and redo steps are still there (`its undo: Someday: no` 268 ms, `its undo: Mark processed` 264 ms, and the busiest list).
    - 2026-11-04, phone, 116 steps: none of them. Only *Delete*'s and *Empty trash*'s undo and redo remain. Delete empties the list, so its refresh is short.
    - 12 fewer steps means six commands × (undo + redo). The run also fell from 11.8 to 6.7 min, about the ~15 s each of the 12 missing steps would have taken.
  - The registry and the sweep's contexts didn't change in the range (`git log b2d072b..HEAD -- tests/perf packages/core/src/commands`: only `lingers: 'completion'`). `notRun` (`sweep.spec.ts:226-227`) checks that every palette command is run, but not that every command's undo is.
- **Canonical approach:**
  - Whether a command offers an undo is the undo history's fact, not the toast's.
  - `sweepOne` reads the history's version before and after the command, through the dev hooks: the store's `undo.version`, which `createToasts` already reads (`apps/app/src/store.ts:121`). It times undo and redo whenever the version moved, however long a toast stays.
  - The `edit.undo` and `edit.redo` runs go by the history too. `runCommands(page, ['edit.undo'])` already does.
  - `offeredUndo` then goes. Its comment's reason ("its toast's, not one already showing: the import's would undo every task") is met by comparing versions before and after.
- **Guard:** the history-based check is the guard: no toast time can hide an undo. To keep it from regressing, add a soft check that a command which moved the history has an undo entry in `results`, derived from the run, not listed.
- **Status:** done, 2026-11-04 (1a4077e, 39fa3aa): the history's version decides and runs the timed undo; `expect.soft` that each timed undo and redo moved it; the phone sweep rerun alone times the bulk undos for real (125 steps, 12.1 min)

#### R-365 "Is the list hidden?" is now written four times as `getClientRects().length`, one of them added in the range, while the architecture's recipe names `row-height.ts` as the place that knows
- **Severity:** minor (priority 1).
- **Evidence:**
  - The question "is this element drawn (not under a phone screen, where every size reads 0)?" is asked in four places:
    - `packages/ui/src/logic/row-height.ts:9`: `el.getClientRects().length > 0`, a hidden row keeps its height.
    - `packages/ui/src/logic/keep-in-view.ts:101`: `shown: () => !!o.scroller()?.getClientRects().length`.
    - `packages/ui/src/components/TaskList.vue:163`: `!rowProbe.value?.getClientRects().length`, the row probe.
    - `packages/ui/src/components/TaskList.vue:144`: `shownOffset`, `scroller.value?.getClientRects().length`. d787abc added this one, the virtualizer's offset dropped while hidden.
  - `docs/architecture.md` §5 ("A screen or pane") says: "a size observer there ignores a hidden element (`row-height.ts`)". `docs/owners.md` row 76 names `rowHeight` but not the hidden check as a concept. The fix in fc8407d and d787abc searched `useVirtualizer(`, not the hidden check's own form.
- **Canonical approach:**
  - One exported predicate in `row-height.ts`, for example `isDrawn(el: Element | null | undefined): boolean`, with its reason in one comment ("on the phone a screen under another stays mounted, hidden; every size reads 0").
  - `rowHeight`, `listRevealer`'s `shown`, the row probe and `shownOffset` call it.
  - Owners row 76 names it, and §5's sentence points to it.
- **Guard:** a signature `hand-written-hidden-check` (`getClientRects\(\)\.length` outside `row-height.ts`). Its caught case is TaskList's form and its passed case is the predicate itself.
- **Status:** done, 2026-11-04 (1a4077e, 39fa3aa): `isDrawn` in row-height.ts, used by all four and by `widthWatcher` (EntryField's); signature `hand-written-hidden-check`; owners row 76, §5

#### R-366 `createAppState`'s `max-lines-per-function` exception gives its reason as "61 lines", but the function is 65, and the fast lint's "unused" report on it isn't in B-28
- **Severity:** minor (priority 4: a comment that no longer describes the code; §7, the reviewer must agree with each exception's reason).
- **Evidence:**
  - `apps/app/src/state/app-state.ts:100`: `// eslint-disable-next-line max-lines-per-function -- the app's state as one literal, a field a line (61 lines): …`.
  - `npx eslint -c eslint.arch.config.js --no-inline-config apps/app/src/state/app-state.ts` gives `101:8 Function 'createAppState' has too many lines (65). Maximum allowed is 60`.
  - d787abc's message says the same ("arch:check counts the function 5 lines over without it"), but the comment wasn't changed. The memory rule for a small overrun ("61 vs 60 gets a reasoned exception") was the exception's premise, and 65 is a different judgement.
  - The same commit keeps the exception because "the plain lint pass calls it unused because that rule is only in eslint.arch.config.js". That is exactly B-28's class. B-28 names `node.ts`' two disables and `App.vue`'s `max-lines`, not this one, so a later fix of B-28 that lists its cases could miss it.
- **Canonical approach:**
  - Correct the reason to the measured count (65), or split the literal if 65 no longer passes the "small overrun" judgement.
  - Add `app-state.ts:100` to B-28's list of directives the fast lints call unused.
- **Guard:** none worth a gate. The reviewer checks an exception's stated measure against the rule's output.
- **Status:** done, 2026-11-04 (1a4077e): the reason says 65 lines, kept (the literal would otherwise be built in two places); B-28 lists it
