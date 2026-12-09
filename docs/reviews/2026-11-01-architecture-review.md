# Architecture review, 2026-11-01 (mid-Phase 5, as at an exit)

This review follows [prompt.md](prompt.md), run in the middle of Phase 5 at the owner's request (2026-10-26). It covers the code at `4b47f7fe`. Priority 7 was "Readiness for Phase 5's exit (the owner's week on the iPhone and iPad) and Phase 6 (the Hermes agent)". It stands in for the scoped review that was due (ADR 170).

Reviewed up to: `4b47f7fe`

`perf:sweep` (ADR 186 decision 4): not run with this review; the Mac was under outside load all session (load average 9–88: another project's checks, `fseventsd` at 100–140% CPU). It runs alone, on a quiet Mac, before the findings below are called done; its result goes in `docs/reviews/2026-10-20-delegated-decisions.md`'s D92.

Ids continue the numbering: findings R-316 to R-341, questions Q109 to Q120.

**How it was done.** Five reviewers worked in parallel, read-only, on the strongest model: core, filter and storage (C); `apps/*` and the store (A); `packages/ui` (U); tests and tooling (T); spec and ADR agreement, Phase 5's readiness, `infra/`, R-204–R-211 and the backlog (S). Probes ran in the scratchpad, never in the repo: C's `zz-probe-c*` tests (C-1, C-2), A's `probe.test.ts` (A-1), T's `probe-guard.mjs` and `e2eonly.ts` (T-2, the e2e-only spec IDs), S's `spec-check.ts --phase-exit` (S-1). Each finding says what was confirmed.

They wrote 35 findings and 16 questions. Merged: **26 findings**, **12 questions**. The merges: the iPad under a finger (U-1, S-2: R-316); [DROP-08] held only by the editor (A-4, U-2: R-320); the review records (T-5, A-8, U-9, S-6: R-341); the questions on those (Q-U1 and Q-S3: Q109; Q-A1 and Q-U2: Q110). C's note on the agent's repair trigger joined S-4 (R-324).

## Summary

1. **Completing a selection that holds a task and one of its subtasks fails** (R-317, confirmed). With another open subtask unselected, *Complete* → *Complete all* (and *Move to…* the Logbook → *Complete all*) throws ADR 157's double-write refusal and saves nothing. *Select all* makes exactly this selection. The rule "a selected task whose ancestor is selected goes with it" (ADR 081 decision 5) is written twice and missing in two operations.
2. **Two Phase 5 spec IDs were never built** (R-318, confirmed): [UI-91] export through the share sheet, and [UI-27] the phone's deadline chip. `phase:exit` fails on both. The week starts with *Erase…* on the iPhone, whose *Export first* uses the download [UI-91] exists to replace.
3. **"Under a finger" means two things** (R-316): sizes, the floating + and tags-as-text follow the pointer; the selection mode, the row menu's moves, the swipe and `touch-action` follow the phone's arrangement. An iPad without a keyboard can't select several tasks, re-nest or reorder, and opening a task there rests on a double tap no test makes.
4. **The selection is judged by its rows in view** (R-319, confirmed): after *Select all*, the bulk pane, the selection bar and *Complete/Reopen*'s label read the row cache, which holds the rows in view, so they show shared values that are mixed, or *Reopen* for a command that completes.
5. **Rules the Phase 6 agent would copy**: [DROP-08]'s blocking check lives in the editor (R-320); the repair schedule and the serial queue live in the app (R-324); a task's liveness is checked by some writers only, so the agent would report success on a task the owner deleted (R-321). B-19 (`Changed<ViewPatch>` made only in ui) must come before the agent's first tool.
6. **The view editor's unsaved draft is lost when iOS ends the app** (R-322), against [UI-90]'s general promise.
7. **R-204's phone snapshots were built by hand in five stories** (R-323), not as ADR 174 decided; most screens the week uses have no 390px snapshot.

## Findings

### Duplicate sources of truth

#### R-317 ★ An operation over a selection holding a task and its subtask: the ancestor rule is written twice and missing twice, so *Complete all* and a drop that completes fail
- **Severity:** structural (a stuck action in daily use; every new operation over `ids` repeats it). Reviewer C-1; confirmed by probe.
- **What happens:** select a parent and one of its subtasks, the parent having another open subtask unselected; *Complete* → **Complete all**. `completeTasks` completes the parent with `'all'`, which completes the selected subtask; the loop then reaches that subtask, `updateTaskTx` reads the stored row (still open: reads don't see the step's writes), stamps a new `completed_at`, and `Tx.write` refuses (`One step wrote task.completed_at … twice (ADR 157)`). Nothing is saved. The same through *Move to…* or a drop on the Logbook after "Complete all" (`applyViewToTasksTx` → `completeTaskTx` per task). The same selection dropped on a view whose rule sets the parent (`under:X`) flattens the branch, where *Move to…* a task keeps it (`movingBlock`) (Q111). `deleteTasks` has the rule but from the schema of the last refresh, with one `deleted_at` per top: a selection changed by sync since, or a loop not yet repaired, hits the same refusal (rare; probe confirmed).
- **Evidence:** `packages/core/src/ordering.ts:160-180` `movingBlock` (a fresh walk, used by `moveTasks`, `indentTasks`, `outdentTasks`); `packages/core/src/operations/tasks.ts:155-160` `deleteTasks` (schema ancestors, a `now()` per top at `tasks.ts:288`); `operations/tasks.ts:78-86` `completeTasks` (no rule); `packages/core/src/into-view.ts:136-162` `applyViewToTasksTx` (no rule; `completionChoice` excludes selected subtasks from the question, not from the writes). `operations/tasks.test.ts:175-176` drops `[a, b, mow]` on the Logbook but never answers "all".
- **Canonical:** one core `selectionTops(ctx, ids)` (`movingBlock`'s walk without the drawn order), the start of every operation over `ids` that acts on branches. `completeTasks` works out its set once (open tasks among the ids, plus with `'all'` the open subtasks below the tops, deduplicated) and writes each once with one `completed_at`; `deleteTasks` takes the fresh tops with one `deleted_at` for the operation (one Trash entry per command, as [TREE-13] reads); `applyViewToTasksTx` completes through the same set, and its parent rule follows Q111.
- **Steps:** extract `selectionTops`, route `deleteTasks` through it; rewrite `completeTasks` as one set and one timestamp; give `applyViewToTasksTx` the same; tests for Complete, Move to Logbook and Delete over `[parent, child]` with an unselected open subtask, each choice; a selection changed by `writtenElsewhere`; a loop.
- **Spec/ADR:** a sentence in [TREE-11] and [DROP-11]; Q111's answer amends ADR 081 or [DROP-11].
- **Guard:** a test built from the operations catalogue (as `tests/sync/operations.test.ts`): every exported operation whose input has `ids`, run on `[parent, child]` with an unselected open grandchild under `testClock`, with each `SubtaskChoice`, must not throw and writes each row at most once.
- **Lessons:** 1 and 7. Their guards didn't hold: §4 rule 10's coverage drives each operation with a simple selection, and nothing is built from "operations that take `ids`". ADR 157's check worked as designed.
- **Status:** done (d6abfbe and its review's fixes after it; Q111 answered by D94).

#### R-319 ★ The selection's rows are loaded only by a refresh: the bulk pane, the selection bar and *Complete/Reopen*'s label judge a selection by the part in view
- **Severity:** debt (★: wrong at 10,000 tasks on the iPad and the phone in the week). Reviewer A-1; confirmed by probe.
- **Evidence:** `apps/app/src/state/selection.ts:109` `selectAll` sets the selection and loads no rows (`selectIn` too, for a ⇧-click across dropped rows); `selection.ts:144-146` `selectedRows = rowsOf(state.selection)` keeps the loaded ones, `allSelectedDone` decides from them; `state/panes.ts:25-40` takes shared/"Mixed" from `selectedRows` and `count` from the selection; `state/menus.ts:103` labels the bar from `allSelectedDone`; the command decides from a fresh read (`packages/core/src/commands/tasks.ts:161-164`). Probe: three tasks, two tagged `#work`, two in view; after *Select all* the pane says `count: 3`, tags `#work` shared. And `loading.ts:157-165` then re-reads every selected row at every refresh: 10,000 after *Select all* (suspicion on the cost; B-85 covers the commands, not the refresh).
- **Canonical:** a core `selectionSummary(core, schema, ids)` (each field shared or mixed, whether all are done), one query per `IN_CHUNK`, kept in the store and recomputed in the job that changes the selection and in the refresh; the pane, the bar and the label read it; `reloadRows` keeps one selected task, not the selection.
- **Steps:** the core function with tests (mixed, shared, all done, ids gone); one place the selection's writers mark it stale; point `bulkPane`, `allSelectedDone`, `SELECTION_BAR` at it; drop the selection from `reloadRows`' kept set; the probe's case as a store test; the sweep's every-task-selected context (B-85) times it.
- **Spec/ADR:** none ([UI-51], [CMD-26] say what shows).
- **Guard:** the store test; `selectedRows` removed, so nothing computes from the cache (a type).

- **Status:** done (1508bd9, 2bfb260: core `selectionSummary`; the pane, the bar, the pickers; the runner's `after`; timed by the sweep, D92).
#### R-326 A gesture's lift swallowing its click is written twice, the drag's copy without the swipe's protections
- **Severity:** debt. Reviewer U-4.
- **Evidence:** `packages/ui/src/logic/row-press.ts:31-54` `liftClickSwallower` (ends at the next press or after `SWIPE_CLICK_MS`, review N1 of 27a6765); `apps/app/src/App.vue:214-217` its own capture listener, removed after `setTimeout(…, 0)`, neither protection; `App.vue:181-213` the drag's window listeners, pointer handling in a component beside ui's `row-press.ts`.
- **Canonical:** ui's `liftClickSwallower`, exported, used by the drag's end; the drag's listeners in a ui logic module beside `row-press.ts`, tested on fake windows; App.vue keeps the store calls.
- **Spec/ADR:** none. **Guard:** the unit tests.
- **Status:** done (the 76th session): `liftClickSwallower` in `lift-click.ts`, the swipe's and the drag's; the drag's window listeners in `drag-pointer.ts` (`useDragPointer`), tested on a stand-in window; App.vue keeps the store calls. `LIFT_CLICK_MS` for both.

#### R-338 Three hand-built filter contexts beside the one R-100 made
- **Severity:** minor. Reviewer T-4.
- **Evidence:** `packages/ui/src/testing.ts:9` `EDITOR_CONTEXT` ("one for the tests and the story"); `packages/ui/src/logic/builder.test.ts:7-14` and `view-editor.test.ts:11-16` build their own, with other ids and options; `packages/filter/src/testing.ts:42-78` the catalogue-derived one (ADR 050); `packages/ui/src/logic/format.test.ts:46,60` use option id `p1` against R-103's `o-<label>`.
- **Canonical:** filter's `FIXTURE_PROPERTIES` through `withIds`; `EDITOR_CONTEXT` derived from it with UTC's day start; the two local contexts and `format.test.ts`'s ids replaced.
- **Guard:** the reviewer (item 7, "data made the way the app makes it"); too few hits for a signature (rule 11).
- **Status:** done (the 76th session): `FIXTURE_FILTER_PROPERTIES` in filter's testing; `EDITOR_CONTEXT`, builder's and the view editor's contexts derived from it; format's ids by `fixtureOptionId`.

### Layering and boundaries

#### R-320 [DROP-08]'s blocking check lives in the editor alone; the agent's `create_view` would need a second copy
- **Severity:** debt (Phase 6). Reviewers A-4, U-2.
- **Evidence:** `apps/app/src/state/editor.ts:51-54` runs `viewRuleCheck` over samples it reads (`:93-95`); `packages/ui/src/logic/view-editor.ts:263-264` `canSave` refuses on `blocking`; `packages/core/src/operations/views.ts:37-42` `checkView` asks only the shape and `viewProblems`; [AGENT-13] gives the agent `create_view`/`update_view` over `createView`/`updateView`.
- **Canonical:** core owns "may this view be stored": one function wrapping `dropRuleSamples` and `viewRuleCheck`'s `blocking`, refused by the operations; the editor's button asks it.
- **Steps:** Q110 first; then the function, `canSave` keeps the editor's own state plus the core call, a core test that a blocking view writes nothing.
- **Spec/ADR:** [DROP-08] says "Editor validation"; Q110's answer says who else refuses.
- **Guard:** the core test; the agent's tool tests reuse it.
- **Lesson:** 6, in its first form (one writer checks).
- **Status:** done (the 75th session): Q110 answered by D99 (every save that writes a view's filter or rules; not a rename, not an import); `blockingRuleProblem` (rule-check.ts) refused by `createView` and `updateView`; [DROP-08] says so; views.test.ts.

#### R-324 The repair schedule and the serial queue live only in the app; Phase 6's replica would copy them
- **Severity:** debt (Phase 6). Reviewer S-4, with C's note.
- **Evidence:** §4 rule 4's schedule is implemented only in `apps/app/src/changes.ts:20-61` (`maintenance()` after the start and each change from elsewhere, then catch up), guarded by `apps/app/src/state/second-start.test.ts`; one job at a time (ADR 053, 177) is `apps/app/src/runner.ts`. Neither imports Vue or the DOM. ADR 087 expects the agent to run repairs.
- **Canonical:** the schedule in core over a `post`-like seam (`scheduleRepairs({ post, maintenance, onRepaired })`); the runner's chain in a module both apps take; the app keeps its busy notice and targets.
- **Steps:** Q118; move them with their tests; the agent wires the same, with its own second-start test.
- **Spec/ADR:** an ADR at Phase 6's start. **Guard:** the moved tests; ADR 053's signature follows the file.
- **Status:** fixed: B-141 closed in 533859b (the queue and the change tracker core's, ADR 250's *As built*); the agent's own second-start test is `tests/sync/agent-join.test.ts` ("writes nothing to the account, joining or starting again"). Recorded 2026-12-09 (R-701).

#### R-329 Which new-task control shows is decided twice in App.vue
- **Severity:** minor. Reviewer A-7.
- **Evidence:** `apps/app/src/App.vue:341` (`store.header.value.newTask && !store.state.phone && !pointer.finger()`) and `:416` (`(store.state.phone || pointer.finger()) && !store.state.selecting && …`): meant as complements, the second has `selecting`; only end-to-end tests check the pair.
- **Canonical:** the store's header says `newTask: 'header' | 'floating' | null`, worked out in `chrome.ts` from `offersNewTask`, the arrangement, `selecting` and an injected pointer; App.vue binds it. Follows R-316's `finger` in the state.
- **Status:** done (the 76th session): `newTaskControl` in `chrome.ts`; a store test.
- **Guard:** a `chrome.test.ts` case per device.

### One canonical way per job

#### R-316 ★ What a press means follows the phone's arrangement, not the finger: an iPad without a keyboard can't select several tasks, re-nest or reorder
- **Severity:** structural (the iPad is in the exit's week; each new touch affordance must pick one of two meanings). Reviewers U-1, S-2.
- **Evidence:**
  - Two facts with different reach: `phone` is in the store's state and core's context (`packages/core/src/commands/registry.ts:170`); `finger` is a ref in `App.vue:55` (`windowPointer`, `apps/app/src/arrangement.ts:49-58`), so no command or store menu can ask it, and `phone || finger` is written by hand (`App.vue:341`, `:416`, `TaskList.vue:422`).
  - Pointer-based: the sizes (`[data-pointer='coarse']`), the floating + ([UI-96]), tags as text.
  - Arrangement-based: `selection.start` offered only when `ctx.phone` (`navigation.ts:41`), the tap toggling only when `d.phone() && d.selecting()` (`click-intent.ts:143`); the row menu's Indent, Outdent, Move up, Move down only on the phone (`apps/app/src/state/menus.ts:51-53`); the swipe and `touch-action: pan-y pinch-zoom` only on `.tree.phone .slot` (`row-press.ts:66-71`, `TaskList.vue:610-613`).
  - So on an iPad held in the hand: selecting several has no path (⌘/⇧-click need a keyboard; `touch-paths.test.ts` excuses `selection.extendDown` with "the selection mode is the phone's way", false there); a finger press becomes a drag after `DRAG_START_PX` whatever its `pointerType`, or the browser takes it as a scroll and sends `pointercancel` (which, is a suspicion; the missing `touch-action` is certain); opening a task is `dblclick` (`TaskRow.vue:123`) and every iPad test opens the pane with Space (`ipad.spec.ts:44, 73, 92, 120, 131`, suspicion that a double tap works); a tap on a recognised word in the list's entry row, which the iPad's + opens since ADR 187, keeps it as text (`EntryField.vue:296`: only the sheet passes `touch`, OQ-26's problem); a chip's order in the view editor is HTML5 drag or ⌥←→ (`ChipChooser.vue:97-101`, suspicion on touch, the phone too).
  - The iPad's + focuses the entry row after a queued job, outside the tap (suspicion; on progress.md's to-confirm list). [UI-96] says an iPad with a trackpad is a finger; `arrangement.ts:46`'s comment says a trackpad changes the main pointer (suspicion).
- **Canonical:** `phone` decides layout (screens, sheets, the bar, the indent); `finger` decides what a press means, in the store's state and core's context as `ctx.finger`. The selection mode, the menu's moves, the caret rule follow `finger`; the press handler chooses drag or swipe/scroll by the event's `pointerType`; `touch-action` applies under `[data-pointer='coarse']`. Which meanings an iPad takes: Q109.
- **Steps:** Q109; ADR 172/173 amended, [UI-26], [UI-84], [UI-85], [UI-89] reworded "under a finger"; `finger` in `AppState` and `CommandContext`; the chosen gates read it; `row-press.ts` by `pointerType`; the three hand-combined expressions go; an iPad end-to-end test per path by `tap()` with no key (open a task, select several, re-nest or move, a scroll that starts on a row, type in the entry row).
- **Guard:** the `finger` field (a type); `touch-paths.test.ts` asking its three groups for the coarse desktop arrangement too (built from the registry).
- **Lesson:** 7 (a second path around the rule), across devices.

- **Status:** done under D96 (da621b1 and its review's fixes): `finger` in the state and context, `touchFirst`, the press by `pointerType` (`byMouse`), the bar in the column, *Done* in the header; left by D96 for the owner's iPad check: a tap opening a task, the swipe; the chips' order under a finger is B-93; a long-press after a completion in WebKit, B-92; a finger's press scrolling, not dragging, is proved by `row-press.test.ts` alone (an e2e scroll by touch isn't one Playwright makes).
#### R-327 Folding acts on the view open when its job runs, not the one the tap was on
- **Severity:** minor (§3's queue row). Reviewer A-2.
- **Evidence:** `apps/app/src/state/folding.ts:28` (`const view = state.viewId`), `:32-33`; `foldAll` (`:43-54`) mixes the pinned `t.selection` with the live `d.listRows` (`:46`) and `d.navigable` (`:52`); `Target` pins `view` and `drawn` (`apps/app/src/target.ts:12-14`). A chevron or *Collapse all* queued behind a slow view switch folds the next view.
- **Canonical:** `changeFold(t.view?.id, …)`, `foldAll` from `t.drawn`; the entry row's and creation's own calls stay on the open view (key-like).
- **Status:** done (the 76th session): the fold is the target's view's; *Collapse all* queued behind a switch leaves the next view's selection alone (the rows it maps are the live list's after the fold, not `t.drawn`, which is the list before it); a store test.
- **Guard:** a store test: a queued switch, then a pinned *Collapse all*, folds the first view.

#### R-331 The task list brings a row into view three ways
- **Severity:** minor. Reviewer U-3.
- **Evidence:** `TaskList.vue` `scrollTo` (`virtualizer.scrollToIndex`, the active row), `keepInView` (the made task, re-checked 10 frames: its reason, the estimate wrong while titles wrap, applies to the others), and the entry row's `scrollToIndex` then a focus that waits. `@tanstack/virtual-core` 3.17.11 already re-aims `scrollToIndex` (`reconcileScroll`, one stable frame; read in `node_modules`). Suspicion: either `keepInView` repeats the library, or the library's one frame fails on the phone and so do the other two. Since 25c61d1 the active row's watch also holds B-89's pointer exception.
- **Canonical:** one "reveal this row" in the list, used by all three, after measuring the library alone on the phone story with wrapped titles at 24px.
- **Guard:** the reviewer; the made-task test covers one caller.
- **Status:** done (the 75th session): measured on the phone at 2,000 tasks: the virtualizer's own scroll alone lost the made task 10 of 10 and a far row chosen from outside it (drawn, out of view); one `createRevealer` (`keep-in-view.ts`) now serves the active row, the made task and the entry row, owing a row chosen or hidden while the list was under a screen. [UI-55] says so.

#### R-332 The header's "⋯" is restyled from outside, and its 30px written two ways
- **Severity:** minor (this range, ADR 188). Reviewer U-5.
- **Evidence:** `packages/ui/src/components/ViewHeader.vue:75-82` `.options` `30px` literals; `:97-107` `.options-more :deep(.bar-button)` overrides seven of BarMore's declarations with `var(--control-h-small)`.
- **Canonical:** one class for the header's square icon buttons, sized by `--control-h-small`; BarMore takes its trigger's class from its caller.
- **Status:** done (the 76th session): `.header-button` in app.css for the quick filter's and the "⋯"; BarMore's `look`.
- **Guard:** the reviewer; `ViewHeader.story.vue`'s snapshots.

#### R-325 The perf folder's browser specs are outside every e2e signature: the sweep reaches the dev hooks 28 times where specs may reach them none
- **Severity:** debt (lessons 8, 15). Reviewer T-1.
- **Evidence:** the signatures' e2e scope (`scripts/arch/scopes.ts:22`, `scripts/lib/paths.ts:45`; `test-signatures.ts:16`) is `tests/e2e/**`; ESLint counts `tests/perf/*.spec.ts` as e2e code (`eslint.arch.config.js:70`). `tests/perf/sweep.spec.ts` uses `__cinnabar` 28 times (`onPick`, `run`, `select`, `trashActions.select`, `pickerProps`, `quick.type`), `browser.spec.ts` 4; `e2e-app-handle` holds `tests/e2e/` to zero. The sweep isn't in the full run, so a renamed hook breaks it unseen. Its `// e2e-wait-literal:` comments (`:80`, `:183`) answer a check that never reads it.
- **Canonical:** one pair in `scripts/lib/paths.ts` (`E2E_SPEC_GLOBS`, `E2E_CODE_GLOBS` with `PERF_BROWSER_GLOB`) for the signatures, ESLint and `paths.test.ts`; the sweep's hook calls behind typed helpers in `tests/e2e/support/` (Q119).
- **Guard:** the signatures over the shared list; a `paths.test.ts` row that `tests/perf/sweep.spec.ts` is e2e code for both tools.
- **Lesson:** 15: R-99 closed the test-code list; ADR 178 split the e2e list again and only ESLint followed.
- **Status:** done (the 76th session): `E2E_SPEC_GLOBS`, `E2E_CODE_GLOBS` in `scripts/lib/paths.ts` for the signatures and ESLint; the perf specs' hook calls behind `tests/e2e/support/perf.ts` (Q119); a `paths.test.ts` row.

### Accretion

#### R-321 Whether a task is live is checked by some writers and not others: a tag or property value lands on a task in the Trash, or deleted forever
- **Severity:** debt ([AGENT-17]: the agent would report success on a task deleted meanwhile). Reviewer C-2; confirmed by probe.
- **Evidence:** checks: `updateTaskTx` (`packages/core/src/tasks.ts:134`), `setFlagTx` (`:242`), `moveTaskTx` (`:222`, `:224`), `createTaskTx`'s parent (`:112`), `deleteTaskTx` (`:287`). Doesn't: `addTagTx` (`:144-150`), `removeTagTx` (`:152-155`), `setTagsTx` (`:170-176`), `setPropertyValueTx` (`:206-213`), `writeOptionRows`; their callers `changeTags`, `changeOption`, `setPropertyValue` and `updateTask`'s list and value branches (`operations/tasks.ts:202, 225, 238, 276-282`) add none. Probe: `updateTask` refuses `{ title }` on a trashed task and writes `{ tags }`; `changeTags` writes on a purged one. Two refusal wordings for one outcome (`tx.ts:76`, `tasks.ts:97`).
- **Canonical:** the operation resolves its ids once at entry, `liveTasks(ctx, ids)` (one query per `IN_CHUNK`), refusing in `liveTask`'s words before anything is written; the `…Tx` writers stay unchecked (restore, undo, repairs, import write non-live rows on purpose). It gives B-85 its single read.
- **Steps:** `liveTasks` beside `liveTask`; first in `changeTags`, `changeOption`, `setPropertyValue`, `updateTask`, `editTaskInRow`, `completeTasks`, `reopenTasks`, `deleteTasks`, and the moves (their per-task `liveTask` goes); tests with a trashed and a purged id.
- **Spec/ADR:** "or isn't live" beside [AGENT-04].
- **Guard:** a catalogue test: every exported task operation taking an id, given a trashed and a purged id, throws `CoreError` and writes nothing.
- **Status:** done (f2f44dd and its review's fixes): `liveTasks` at every task operation's entry, a catalogue test of the module's exports, [AGENT-04] and [CMD-56]; the per-task `liveTask` left in the moves and `deleteBranchTx` (redundant now) and `updateSelection`'s extra read per task are B-85's.

#### R-330 `openTaskTitles` says "in the outline's order"; it sorts by `order_key` across every parent
- **Severity:** minor. Reviewer C-3.
- **Evidence:** `packages/core/src/query.ts:336-343` `ORDER BY order_key, id` over all open tasks; `order_key` orders siblings only ([TREE-05]), so subtasks of different parents interleave. The [CMD-11] test (`commands/commands.test.ts:704-707`) uses top-level tasks only. Predates the range (`queryTasks`, `:317`), but 42b9e81's comment and test assert it.
- **Canonical:** tree order worked out in core, or a stated order (by title): Q112; then the comment and a test with a subtask under two parents say what holds.
- **Status:** done (the 76th session): D100, tree order, the walk through done tasks; [CMD-11]; a test.

#### R-333 Lengths in px beside text that scales or fields that grow under a finger
- **Severity:** minor (ADR 184 decisions 3, 7). Reviewer U-6.
- **Evidence:** `TaskList.vue:560, 569` an 18px line for `--text-hint` (19px at a 24px title); `Sidebar.vue:241, 250` a 14px badge for `--text-badge` (16px at 24); `DropRulesEditor.vue:72` and `ViewLayout.vue:104` `line-height: 30px`/`32px` beside fields 44px under a finger (suspicion: not rendered there); `DropRulesEditor.vue:66-68` `.form-control.value { width: 160px }` never applies (`.rule .form-control { width: 100% }` later, same specificity).
- **Canonical:** a length holding text from a scaled token or a unitless `line-height`; one aligned with a field from the field's token.
- **Guard:** a `design.test.ts` case refusing a px `line-height`/`height` in a rule that sets a `--text-*` role; these four are its cases.
- **Status:** done (the 76th session): the four lengths from the text (unitless, `lh`) or the field's own height (`max(var(--field-h), var(--press-min))`, worked out on the element: a root token would miss a component's own `--field-h`); the dead 160px rule gone; stylelint refuses a px `line-height` anywhere (stronger than the design test asked).

#### R-334 `toViewInput` applies view defaults a second time, through a parameter only a test passes
- **Severity:** minor. Reviewer U-7.
- **Evidence:** `packages/ui/src/logic/view-editor.ts:43-46` fills `layout`/`layout_opts` from `base ?? NEW_VIEW`; its one product caller passes no `base` (`apps/app/src/state/editor.ts:173`), only `view-editor.test.ts:181` does; core's `filled`/`viewColumns` (`operations/views.ts:30-35, 51`) are "the one place a write applies the defaults" (R-68); `draftAsView` (`:66-71`) assembles a whole view beside core's.
- **Canonical:** core's `filled` alone; `toViewInput` sends the draft's fields; the rule check's view from a core function (§2: a preview calls the write's function).
- **Guard:** the reviewer (knip doesn't see a test-only parameter).
- **Status:** done (the 75th session): `toViewInput` sends the draft's fields; `draftAsView` is core's `viewAsStored` (the write's own defaults, `filled`), which the write's rule check uses too.

#### R-335 The Trash draws every deleted branch with its buttons, unvirtualized (suspicion)
- **Severity:** minor. Reviewer U-8.
- **Evidence:** `TrashScreen.vue:66` draws every row, each a `CommandButton` per command (`:78`); the task list is virtual ([UI-29]). After *Select all* → *Delete* of separate tasks the Trash can hold thousands. Not measured.
- **Canonical:** measure opening the Trash at 5,000 rows in WebKit (B-85's large-Trash sweep context times its commands, not its drawing); over the speed bar, the list's virtualizer.
- **Guard:** a `perf:browser` case, if slow.
- **Status:** measured, under the bar: closed (2026-11-02, the 77th session: opening a Trash of 5,000 deleted tasks, every row drawn, 451–462 ms in WebKit and 351–405 ms in Chromium, unslowed, on the built app; the owner's bar is about 500 ms; no virtualizer)

#### R-340 `onFault`'s comment describes ADR 053's watchdog, which ADR 177 removed
- **Severity:** minor. Reviewer A-3.
- **Evidence:** `apps/app/src/store.ts:68` "a queued job that never settled (ADR 053)"; its one caller (`:129`) is a `StorageWriteError`; ADR 177 decision 1 removed `StuckJobError`.
- **Canonical:** "[UI-73] A write storage reported failed (`StorageWriteError`, Q72): the banner."
- **Status:** done (the 76th session).

### Spec, ADR and code agreement

#### R-318 ★ Two Phase 5 spec IDs were never built: [UI-91] export through the share sheet and [UI-27] the phone's deadline chip
- **Severity:** structural (Phase 5 can't exit: `phase:exit` fails on both). Reviewer S-1; confirmed by probe and by the author.
- **Evidence:** [UI-91] (`docs/spec/ui.md:133`, ADR 172 decision 6): the only export path is a blob link (`apps/app/src/download.ts:5-12`, called from `apps/app/src/state/commands.ts:145`); `canShare`/`navigator.share` appear nowhere. The week starts with *Erase…* on the iPhone, whose *Export first* (`packages/core/src/erasing.ts:24`) goes to the same download, which R-211 called unreliable in a standalone iOS app. [UI-27] (`ui.md:135`): `packages/ui/src/logic/format.ts:50-51` "the phone's form, [UI-27], comes with Phase 5"; `formatDeadline` is absolute everywhere. `docs/progress.md` says "Building done"; neither is in the backlog.
- **Canonical:** [UI-91]: the store's `download` host (`AppOptions.download`) is the one owner of share-or-download: share where the pointer is coarse (`windowPointer`) and `navigator.canShare({ files })` holds, download elsewhere; a refused or aborted share is no error. [UI-27]: in `format.ts` beside `formatDue`'s `withinNextSixDays`, keyed on the arrangement the chip builder is given (or re-scheduled: Q115).
- **Steps:** Q115, Q116; `download.ts` takes the host and decides, with a unit test on a fake navigator; an `@phone` test with `navigator.share` stubbed; [UI-27] with a `format.test.ts` case and a phone story; both on `docs/phases.md`'s hand checks (*Export* opens the share sheet, *Save to Files* writes it).
- **Guard:** `phase:exit` catches both, at the exit only; its spec part run before a phase's building is called done (an existing command, not a new gate).
- **Status:** done (6d5a7ab; Q115, Q116 answered by D95).

#### R-322 [UI-90] promises what is typed survives the app being hidden or closed; the view editor's unsaved draft doesn't
- **Severity:** debt (the week: edit a view's filter, switch apps, iOS ends the app, the draft is gone). Reviewer A-5.
- **Evidence:** [UI-90]'s first sentence (`docs/spec/ui.md:132`) is general; ADR 175 decision 2 lists drafts (`useDraft`), the entry's text and the row edit's; `apps/app/src/state/typing.ts:31-39` keeps `'entry' | 'rename'` only (`packages/ui/src/logic/typed.ts:6`); `ViewEditor.vue`, `ConditionRow.vue`, `DropRulesEditor.vue` use neither `useDraft` nor `shareTyped`.
- **Canonical:** Q114: either [UI-90] names what it covers and lists the editor's draft as not kept, or the session joins `KeptTyping` as a `'view-editor'` kind (the view id and the changed fields), restored by reopening the editor on it.
- **Guard:** the store test, or the spec line.

- **Status:** decided by D97: [UI-90] names what it keeps; the editor's draft isn't (B-91 if the week shows the loss).
#### R-328 *Reload to update* leaves the view editor without [UI-67]'s question
- **Severity:** minor. Reviewer A-6.
- **Evidence:** `apps/app/src/state/updates.ts:20-23` `reloadToUpdate` applies at once (`service-worker.ts:56-62` reloads); the banner's *Reload* shows over the editor (`UpdateBanner.vue:13`); every other leave goes through `leaveEditor` (`editor.ts:106-111`, `store.ts:230-236`).
- **Canonical:** `reloadToUpdate` through `leaveEditor(() => updates.apply())`.
- **Guard:** a store test: changes in the editor, *Reload to update* asks, `apply` runs only after *Discard*. Lesson 7's guard (operations, the queue) doesn't cover a UI rule like leaving the editor.

- **Status:** done (4cb55c4).
#### R-339 ADR 187 decision 3's reason says `N` isn't offered in the Logbook; it is
- **Severity:** minor. Reviewer S-5.
- **Evidence:** ADR 187 decision 3; `task.new` has no `when` (`packages/core/src/commands/tasks.ts:65-71`), [CMD-20] makes a completed task by `N` there; `offersNewTask` (`packages/core/src/views.ts:295`) hides the controls by the view's id; [UI-96] states what the code does.
- **Canonical:** an "As built" line under ADR 187 naming `offersNewTask`; whether to show them is Q117.
- **Status:** done (the 76th session): ADR 187's As built; Q117 answered by the owner (kept hidden).

### Tests as a mirror of the architecture

#### R-323 R-204 is half closed: ADR 174's phone-width snapshots were built by hand in five stories, and 76 px lengths remain, many in phone-shown components
- **Severity:** debt. Reviewer S-3.
- **Evidence:** ADR 174 decision 3 ("the visual config renders every story that the phone shows at 390px too"); `playwright.visual.config.ts:26` has one Chromium project at 1600×1000; phone variants only in `EntryField`, `SelectionBar`, `PhoneBar`, `TaskList`, `SettingsScreen` stories; none for the task's screen, the views screen, the view's header, the view editor, Help, the Trash, the dialogs as sheets, the toast above the +. `scripts/arch/baseline.json`'s `stylelint/declaration-property-unit-allowed-list` counts 76 in 34 files (`Sidebar.vue` 3, `TaskList.vue` 3, `TaskRow.vue` 3, `ViewEditor.vue` 5, `Combobox.vue` 4, …).
- **Canonical:** a 390px pass with `data-arrangement="phone"` over the stories the phone shows (ADR 174 as written), or ADR 174 amended to a variant per phone-shown story with that list; the phone-shown lengths to tokens, then `arch:ratchet`.
- **Guard:** a story-list test: every component a `@phone` test reaches has a 390px variant, derived from the stories.
- **Status:** snapshots done (the 76th session): the `phone` project over every story but `DESKTOP_ONLY` (ADR 174's As built), stronger than the story-list test (a story is in unless it says why not); the lengths are B-97.

### Tooling

#### R-336 The agent guard refuses reading the architecture baseline and lets some writes through
- **Severity:** minor (lesson 8). Reviewer T-2; confirmed by probe.
- **Evidence:** `scripts/review/guard.mjs:237` `WRITES_IN_CODE` matches `\bopen\(` and `\.write\(`: refuses `python3 -c "…json.load(open('scripts/arch/baseline.json'))"` and `node -e "process.stdout.write(readFileSync(…))"`; lets through `node --eval="…writeFileSync(…)"` (the joined form), a Python heredoc, `dd of=`, `git checkout <ref> -- baseline`. `guard.test.ts:62-83` has no interpreter read. The real protection is `arch:check` (`scripts/arch/check.ts:38-46`).
- **Canonical:** the hook guards the file tools and shell redirections onto the baseline; raises are `arch:check`'s. Drop `codeWrites` for the baseline, or narrow it (no bare `open(`/`.write(`) and read joined `--eval=`.
- **Guard:** the guard's tests, a row per form.
- **Status:** done (the 76th session): no bare `open(` or `.write(`; the joined `--eval=` and `dd of=` read; a heredoc and a checkout named as `arch:check`'s; rows for each.

#### R-337 B-66 names a test that never started a relay; the sync harness's 5 s deadline can't fire under the 5 s test timeout (B-65's cause)
- **Severity:** minor (backlog accuracy). Reviewer T-3.
- **Evidence:** B-66 names `packages/storage/src/evolu/sync-status.test.ts`, which never started a relay; the one that does without `takeErrors` is `tests/sync/sync-status.test.ts` (`:48, :62, :73`). `tests/sync/harness.ts:73` `settled(timeoutMs = 5000)` under the unit project's 5 s timeout (`vitest.config.ts:27`), with no sync test setting its own: "replicas didn't converge" can never show, which is B-65's bare "Test timed out in 5000ms". `sync-status.test.ts:15` waits up to 10 s.
- **Canonical:** B-66's path corrected; B-65's entry names the deadline/timeout relation (the harness's deadline under the test's timeout, so a non-convergence names itself).
- **Status:** done (the 76th session): B-66's path; `settled()`'s deadline 4 s (`SETTLE_MS`), under the 5 s timeout; B-65 says so.

### Records

#### R-341 The records of what is open have drifted
- **Severity:** minor (lesson 13). Reviewers T-5, A-8, U-9, S-6.
- **Evidence:** `docs/reviews/2026-10-26-scoped-review-2.md:20, 29, 38, 47, 56, 65` still say open for R-281–R-286, all fixed (`dd7a7f0a`, `e90deee3`, `cfab4baf` with `09d2d24`, `774e2899`; `5cb1bbf9` says so): the only file the open-findings grep returns, wrongly. B-23 and B-79 in `docs/backlog.md` are one item (`theme-color` follows the system, not the app's theme). `docs/progress.md` lists B-29, closed in `47f7748d`. `infra/web/README.md`'s headers table leaves out `Permissions-Policy` (`scripts/lib/csp.ts:40`, ADR 171 decision 4), which Join's scanner needs ([SYNC-22]).
- **Canonical:** each status names its commit; B-79 merged into B-23; progress loses B-29; the README's row names the permissions policy.
- **Guard:** the reviewer (a fix's review gets its finding's text, ADR 170 decision 3).
- **Status:** done (the 76th session): R-281–R-286 marked with their commits; B-79 merged into B-23; B-29 already gone from progress; the README names the permissions policy (and the opener policy).

## The 2026-10-20 review's Phase 5 findings

| Finding | State | What is left |
|---|---|---|
| R-204 | partly closed | R-323 (snapshots, lengths); B-45 in the backlog |
| R-205 | partly closed | R-316 (an iPad's finger press drags, no `touch-action`); the chip order (R-316, suspicion) |
| R-206 | closed in code | on the exit's hand checks |
| R-207 | closed on the phone | the iPad: R-316 |
| R-208 | closed in code on the phone | the iPad's + (R-316, suspicion) |
| R-209 | closed on the phone | opening a pane on the iPad (R-316, suspicion) |
| R-210 | closed but two IDs | [UI-27], [UI-91]: R-318 |
| R-211 | partly closed | export: R-318; B-76, B-24 in the backlog |

## `infra/`

`infra/relay` matches ADR 135 (its own user and 0700 state, a root-owned `/opt` with Node pinned as `.nvmrc`, localhost only, the sandbox, an owner allowlist that refuses all when empty, the quota, the tunnel's credential), ADR 153 (`/version`) and ADR 162 (Evolu pinned), and names none of the owner's machines or accounts. The one drift is `infra/web/README.md` (R-341).

## The backlog

Checked against the code and `git log`: every entry the reviewers checked is open in the code, none closed without its commit (B-89 was closed by 25c61d1 during the review). Records: R-341 (B-23/B-79, B-29), R-337 (B-65, B-66). The Phase 6 order matters for B-19: `updateView` takes only a `Changed<ViewPatch>`, made only in ui, so B-19 comes before the agent's first tool.

## Open questions

- **Q109** (R-316) On an iPad under a finger, in the desktop arrangement, which of the phone's touch meanings apply: (a) the selection mode ([UI-85]); (b) Indent, Outdent, Move up, Move down in the row's long-press menu ([UI-26]); (c) a tap opens the task ([UI-84]), or a double tap as now; (d) a tap in the entry row's text places the caret (OQ-26 a); (e) the swipe; and should a finger press in the desktop arrangement drag, or scroll? Reviewers recommend (a), (b), (d), a finger press scrolling, and (c), (e) only if the iPad check wants them.
- **Q110** (R-320; answered by D99: every save that writes a view's filter or rules, in core; not a rename, not an import) Does [DROP-08]'s blocking check bind every writer (the agent's `create_view`/`update_view`, an import), or only the editor's Save? Recommended: every writer, refused in core.
- **Q111** (R-317; answered by D94: it stays under its parent) A task and its subtask both dropped on a view whose rule sets the parent: does the subtask stay under its parent (ADR 081 decision 5, as *Move to…* a task does), or take the rule and land under X ([DROP-11]'s "each task individually", as now)?
- **Q112** (R-330) *Move to…*'s list: tree order, or by title?
- **Q113** (answered by the owner, 2026-11-02, in conversation: as words, the editor's; `ruleFromRow` and `ruleValueText` move to core with them) Phase 6: do `create_view`/`update_view` take drop rules as stored JSON or as words? If words, `ruleFromRow` and `ruleValueText` (`packages/ui/src/logic/editor.ts:56-105`) move to core with them.
- **Q114** (R-322) Should the view editor's unsaved draft survive the app being ended while hidden, or should [UI-90] name what it covers?
- **Q115** (R-318; answered by D95: built) [UI-27] before the week, or moved to a later phase (the iPhone checks never asked for it)?
- **Q116** (R-318; answered by D95: built) The share sheet before the week, which starts with *Erase…* and *Export first* on the iPhone?
- **Q117** (R-339; answered by the owner, 2026-11-02, in conversation: kept hidden; `N` stays the keyboard's way to log a finished task) Keep the + and *New task* hidden in the Logbook although `N` works there?
- **Q118** (R-324; answered by the owner, 2026-11-02, in conversation: yes to both, so R-324 moves them to core before Phase 6) Phase 6: does the agent's replica run `maintenance()` after each change it hears, and its tool calls one at a time?
- **Q119** (R-325; answered by the review's recommendation: typed helpers, `tests/e2e/support/perf.ts`) The sweep's hook calls: typed helpers in `tests/e2e/support/` (ADR 058), or a reasoned exception to `e2e-app-handle` for the perf specs?
- **Q120** (answered by the owner, 2026-11-02, in conversation: retired) Is `npm run bench` still wanted? Its baseline (`tests/perf/baseline.json`) dates from 2026-10-02, and it times `queryOutline`, which no product code calls (B-55).

## Suggested order of work

Before the owner's week (Phase 5's exit):
1. **R-317** (a stuck action, confirmed): `selectionTops`, `completeTasks`/`deleteTasks`/`applyViewToTasksTx` through it. Q111 can follow; the double write is fixed either way.
2. **R-318**: the share sheet ([UI-91]) and [UI-27], per Q115/Q116.
3. **R-319**: the selection summary; with B-85, which reads the selection in one query too, and R-321's `liveTasks`, which gives both their single read.
4. **R-316**: `finger` in the state and context, then the meanings Q109 picks, with an iPad test per path.
5. **R-322, R-328**: what the week can lose in the view editor.

Then, grouped by files: R-321 with B-85 (core's selection reads); R-320 and R-334 (the view's save in core); R-326, R-331, R-333 (the list's presses and lengths); R-323 (phone snapshots); R-325, R-336, R-337, R-338 (tooling); the minor ones (R-327, R-329, R-330, R-332, R-335, R-339, R-340, R-341) in a batch or to the backlog with reasons. Before Phase 6: R-324, R-320, B-19, Q113, Q118.
