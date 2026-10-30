# Scoped review, 2026-10-30 (ADR 170)

Reviewed up to: `cec67ef`

This review covers c119138..cec67ef, 20 commits. They are: the fixes for R-281–R-286 and their review fixes (one gated key formatter, `keyOfFor` as the store's `keyOf`, `KEY_GLYPHS`/`useKeyGlyphs`, `helpKeysFor`, the signature `format-keys-outside-owner`; `.text-button`; focus by refs, `BarBack`'s and `CommandButton`'s `focus()`, `SettingsList`'s `focusSelected`, TaskList's `entryField`; `followShown`; `--fab-room` read from the page); the tests' `pastCountdown` and `openQuickAdd`; a view's screen's "⋯" on the phone (D79: `viewScreenMenu`, `viewItems`, `state.menu`'s `'list'`, `TrackedUndoStack`, the row's lead tokens `--row-gap`, `--row-gutter`, `--row-box`, `--check-size`, the chevron's and checkbox's press areas, `Chip`'s `plain`); and the selection mode (D80: `state.selecting`, `selection.start`/`selection.done`, the context's `selecting` and `listShown`, the tap in `click-intent.ts`, `selectNothing`, `SelectionBar.vue` with `selectionBar`/`runSelectionBar`, `FloatingAdd.vue`, OVERLAYS' last entry, ContextMenu's close on unmount, the reconcile in the mode). Ids continue from [2026-10-26-scoped-review-2.md](2026-10-26-scoped-review-2.md). I checked its R-281–R-286 here, and all are fixed: no `formatKeys` is left in ui or the app outside `key-hints.ts`, and no component probes a key's text to learn whether glyphs show; `.text-button` is the one reset (`app.css:94`); `phone-sheets.spec.ts:108-110` reads `--fab-room` from the page; SettingsScreen focuses only its own section rows by selector; EntryField and `followKeyboard` both go through `followShown`. B-70 left the backlog with its commit, and R-283's B-46 was trimmed. B-34, B-36 and B-69 aren't reported again, except where this range adds to them (R-291). The unit tests of the touched modules pass (7 files, 54 tests). No end-to-end test was run.

## Findings

#### R-287 "In the selection mode only a tap selects" is enforced in the reconcile alone; four other paths still replace the selection in the mode
- **Severity:** debt (lesson 1: review F1 of b0510f9 fixed the path it named. D80's reason is that a selection nobody chose must not reach the bar's next action, and the other paths break it the same way).
- **Evidence:**
  - The rule, fixed in one place: `apps/app/src/state/loading.ts:57-58` (`select && !state.selecting`, "in the selection mode only a tap selects: the cursor moves, nothing more").
  - A long-press on a row outside the selection replaces it: `apps/app/src/state/selection.ts:72-75` (`onRowContext`: `selectNow(key, 'replace')`). [UI-85] says "a long-press still opens its menu" in the mode, so after the press the bar's *Complete* acts on that one task, and the tasks chosen before are dropped.
  - ↑ ↓ with a keyboard: `selection.ts:78-81` (`moveSelection`, `'replace'`).
  - A task made other than from the entry is selected alone: `apps/app/src/state/commands.ts:160` (`if (!fromEntry) d.selectNow(created.id, 'replace')`).
  - The palette's pick of a task: `apps/app/src/state/pickers.ts:186` (`openTaskNow`: replace, and the pane opens). The mode stays on, so Back from that task's screen returns to the mode with only that task selected.
  - Beside these, `startSelecting` (`selection.ts:86-90`) writes `selectNothing`'s three fields again (`:48-52`) instead of calling it and then setting `selecting`.
- **Canonical:** one owner decides how a select that isn't a tap behaves in the mode. That is `selectIn` (`selection.ts:35`), which every path above reaches through `selectNow`. In the mode it moves only the cursor for `'replace'` and `'extend'`, as the reconcile does now, unless the spec says otherwise for a path (see the open question). The reconcile then calls the same rule rather than its own `!state.selecting`. `startSelecting` is `selectNothing(state)` followed by `state.selecting = true`.
- **Steps:** put the guard in `selectIn` (or a `selectInMode` that wraps it), and drop the reconcile's own check. Decide with the owner, then test each path in `selection-mode.test.ts`: a long-press on an unselected row, ↓, a task made by *Duplicate* or the palette, and a task picked in the palette.
- **Spec/ADR:** [UI-85] needs a sentence on what a long-press, a key and the palette's task pick do in the mode. **Open question:** should the palette's task pick (Quick find) end the mode, or open the task over it with the selection kept?
- **Guard:** the store tests above, one per entry point (lesson 7).
- **Status:** fixed (D81: one rule in `selectIn`; a long-press adds; the palette's task pick ends the mode)

#### R-288 Whether the undo history changed is counted twice, and the two counts disagree after a failed undo
- **Severity:** debt (priority 1: a second counter beside the owner's; §3, "Tell whether something changed: a counter").
- **Evidence:**
  - Core's count: `packages/core/src/commands/undo.ts:72-76`. `undo()` pops the step (`:73`) and then awaits `revert`. It bumps `changes` (`:76`) only once that returns, so an undo whose write throws has taken the step off and left `version` unchanged. `redo()` (`:82-86`) is the same.
  - The app's count: `apps/app/src/state/undo-history.ts:9, 39-52`. `TrackedUndoStack` keeps its own `moved` ref and bumps it in `finally`, so the views follow the stack even when core's `version` doesn't (review F1 of d469aa0, whose comment says "core takes the step off before it writes"). The fix went into the app's copy, not the owner.
  - The wrapper must also override every getter (`:14-34`) and every mutator to stay right. A method added to `UndoStack` later is silently untracked.
  - Suspicion (not reproduced): a toast's *Undo* names the `version` it was shown for (`packages/core/src/commands/history.ts:20`, `packages/ui/src/logic/toast.ts:43, 55`). After an undo whose write fails, `version` still matches. If that toast is still shown (a `StorageWriteError` goes to the banner, `errors.ts`), pressing *Undo* again undoes the step below, which the toast never named.
- **Canonical:** core's `UndoStack` is the one count. Every change to the stack bumps `changes`, the failed one included (bump in a `finally`, or before the `await`, since the step is already off). The stack takes an optional change listener (`new UndoStack({ changed })`) that it calls wherever it bumps. `TrackedUndoStack` then becomes a factory that passes a listener bumping its ref and wraps only the reads. It no longer overrides `push`, `undo` or `redo`.
- **Steps:** move the bump in core and add the listener. Add a core unit test that a failed undo and a failed redo each move `version`. Reduce `undo-history.ts` to the listener and the tracked reads, and keep its two tests.
- **Spec/ADR:** none ([CMD-15]'s behaviour is unchanged; [UI-72]'s toast Undo gets stricter).
- **Guard:** the core test of `version` after a failed write. A type: if the stack's mutators are private to core and the only hook is the listener, no subclass can miss one.
- **Status:** fixed (core counts every change in a `finally` and calls its `changed` listener; `TrackedUndoStack` overrides only the getters, a test checks it has every one)

#### R-289 The selection bar's *Complete* is always "Complete", though the command reopens when every selected task is done, and the pane for several says "Reopen"
- **Severity:** minor (priority 1: two answers to one label. §3: a control's label that runs a command comes from the command or core's words).
- **Evidence:** `apps/app/src/state/menus.ts:35` gives `task.toggleComplete` the fixed label `'Complete'`. The command reopens when none of the selection is open ([CMD-26], `packages/core/src/commands/tasks.ts:165-168`). The pane for several words the same button through core: `BulkPane.vue:78` uses `completeTasksTitle(count, allDone)` (`packages/core/src/commands/task-words.ts:36`) and `:label="allDone ? 'Reopen' : 'Complete'"`. On a phone view that shows done tasks, selecting two of them puts *Complete* on the bar and *Reopen 2 tasks* on *More*'s screen, for one command.
- **Canonical:** the bar's label comes from the same core words as the pane's. The store's `selectionBar` reads whether all selected tasks are done (as BulkPane's `allDone` is fed) and labels the item "Reopen" or "Complete" through one core function (the verb of `completeTasksTitle`, exported once).
- **Steps:** export the verb from `task-words.ts`, feed `selectionBar` from `selectedRows`, and add a store test with two done tasks.
- **Spec/ADR:** [UI-85] names *Complete* only. **Open question:** should the bar say *Reopen* when every selected task is done, as [UI-51]'s pane does?
- **Guard:** the store test. The duplicated word is for the reviewer.
- **Status:** fixed (D82: core's `reopensAll`/`completeVerb`, read by the command, the pane and the bar)

#### R-290 *Move to…*, and *Complete* when it asks [TREE-11]'s question, end the mode when the picker or question opens, so cancelling loses the selection
- **Severity:** minor (priority 5: behaviour the spec doesn't describe; D80 decided "end the mode in the same job" without the cancel case).
- **Evidence:** `menus.ts:112-113` runs an item that ends the mode as `runThen(id, …, { after: d.stopSelecting })`. `task.moveTo` with no arguments only opens the picker (`tasks.ts:194`, `ui(ctx).openPicker('move')`), and `task.toggleComplete` may only open [TREE-11]'s question. Either way the job succeeds and `after` empties the selection at once. The move or the completion then runs later on the picker's pinned target (`pickers.ts:222`). Esc or Back on the picker or question therefore leaves no mode and no selection. `tests/e2e/phone-selection.spec.ts:67-71` pins this: the bar is gone while the picker is open, and after Esc the test re-enters the mode by hand. D80's "Why" cites Mail and Files, where cancelling *Move* keeps the selection.
- **Canonical:** the mode ends with the act, not with the act's first step. Either the picker's and the question's pick carries the end (`after` passed through `openPicker`'s pinned target and the question's `again`), or the bar ends the mode when its target's tasks change (R-287's rule already keeps a task that left out of the selection). Which one depends on the open question.
- **Steps:** decide, then test cancel and pick for *Move to…* and for *Complete* with an open subtask in `selection-mode.test.ts`, and change the e2e test's expectation.
- **Spec/ADR:** [UI-85] gets a sentence for cancelling, and D80 is amended. **Open question:** does cancelling *Move to…* or [TREE-11]'s question keep the mode and its selection?
- **Guard:** the store tests.
- **Status:** fixed (D82: `Target.endsMode`; the first command on the bar's target that changes data ends the mode; cancelling keeps it)

#### R-291 The selection bar's id table is behaviour keyed by id under an exception that says it isn't; `command-id-list` now has eight exceptions and B-36 still says five; the bar is enabled by its caller
- **Severity:** minor (§7: an exception's reason must hold, and three exceptions mean the rule should change. Lesson 13: backlog accuracy).
- **Evidence:**
  - `menus.ts:33-38`: `SELECTION_BAR`'s exception reads "what the bar offers, not behaviour keyed by id", but its `ends` field decides by id what a press does (`:113`). That is the behaviour the signature exists to catch.
  - `menus.ts:105` is an exception whose reason is "as above". Each exception needs its own reason.
  - `git grep "arch-exception(command-id-list)"` finds eight: `menus.ts:33, 55, 70, 103, 105, 119`, `chrome.ts:83` and `drag.ts:135`. B-36 (`docs/backlog.md`) still says "five reasoned exceptions (`menus.ts` three times …)". This range added three and moved one, and nothing updated the entry.
  - `apps/app/src/App.vue:395` disables every bar item with `:none="store.state.selection.length === 0"`. That repeats each command's `when: hasSelection`, which is B-34's class (a control enabled by its caller) in a new control that B-34 doesn't name.
- **Canonical:** B-36's entry lists the exceptions as they are. The bar's table keeps only order and labels, under a true reason. Whether an item ends the mode is written as what it is (a typed `ENDS_MODE` set with its own reasoned exception, or the outcome of R-290's decision). The bar's items carry the registry's availability for the pinned target, as the palette reads it, instead of `none` (with B-34).
- **Steps:** correct the two exceptions' reasons, update B-36's count and list, and add `SelectionBar` to B-34's entry, or fix it with B-34.
- **Spec/ADR:** none, though B-36's proposal for the owner (rule 11) is now overdue at eight.
- **Guard:** for the reviewer. `command-id-list` can't judge a reason.
- **Status:** fixed (the two exceptions' reasons; B-36 counts eight; the bar's `none` added to B-34)

#### R-292 In the mode the checkbox's "no press" is CSS reaching two components down; the control itself still completes the task
- **Severity:** minor (§2: a rule of what a press does belongs to the logic that owns presses, here `click-intent.ts`, not to a style).
- **Evidence:** `packages/ui/src/components/TaskList.vue:428-431`: `.tree.selecting :deep(.checkbox) { pointer-events: none }`. It reaches through TaskRow into Checkbox's class. The checkbox is still a `task.toggleComplete` `CommandButton` with `role="checkbox"` and the name "Complete …" (`Checkbox.vue:19-29`), and TaskRow isn't told about the mode. Suspicion (not tested): an assistive technology's activation sends the click to the element and not through a pointer (VoiceOver's double-tap does), so it completes the task in the mode, which D80 rules out ("a checkbox that completed in the mode would act on one task"). It also announces a completion checkbox while a tap selects. The e2e test (`phone-selection.spec.ts:26-31`) taps by coordinates, so it can't see this.
- **Canonical:** the row knows the mode. TaskList passes `selecting` to TaskRow, which in the mode draws the checkbox with no command (inert to the accessibility tree, or showing the row's selection). The tap stays `click-intent.ts`'s, so no CSS decides what a press does.
- **Steps:** add the prop, render the checkbox inert in the mode, drop the `:deep` rule, and add an e2e case that clicks the checkbox by role (`dispatchEvent('click')`) in the mode and finds the task open and selected.
- **Spec/ADR:** none ([UI-85] already says the tap on the checkbox selects).
- **Guard:** that e2e case.
- **Status:** fixed (TaskRow's `selecting`: the checkbox is drawn, not a control, in the mode; the `:deep` rule gone; the e2e test finds no checkbox role)

#### R-293 "A menu whose surface went while open" now has two mechanisms, and the new view's "⋯" has only one of them
- **Severity:** minor (priority 3: one way per job).
- **Evidence:** `packages/ui/src/components/ContextMenu.vue:37-45` (new) reports a menu closed when its component unmounts while open. `apps/app/src/state/phone-history.ts:101-105` already closes `state.menu === 'task'` from the state when the task's screen goes or becomes another. Its comment says the state does it "whatever its component said or didn't as it went" (reviews F1 of bd4ca3e and F8 of 0e36e30), because the component may stay mounted while its subject changes. The view's screen's "⋯" (`'list'`, D79) has only the component's report. Suspicion: when the open view changes under an open "⋯" (a sync deletes the view and another opens; ViewHeader stays mounted), the menu stays open with the new view's items, and Back counts it.
- **Canonical:** `state.menu` is the state's to keep right. One watch in `phone-history.ts` closes any `state.menu` whose surface isn't shown (task: the task's screen; list: the view's list with the view it opened on; view: the views screen or the sidebar; row: the row's task still in the list; trash: the Trash). ContextMenu's unmount report stays, for its key layer (`menuOpened`).
- **Steps:** generalise the `taskShown` watch to one `menuSurfaceShown(state)` check. Test the `'list'` case (the open view replaced while "⋯" is open) in `phone-history.test.ts`.
- **Spec/ADR:** none.
- **Guard:** the store test per menu kind, built from `AppState['menu']`'s union so a new kind fails until it has a case.
- **Status:** fixed (one watch in `phone-history.ts` over `menuSurface`, a case per menu kind; a store test per kind)

#### R-294 [UI-87]'s Back order puts the selection mode before the top screen; [UI-85] and the code close the screen first
- **Severity:** minor (priority 5: two spec items disagree, and the code follows one of them).
- **Evidence:** `docs/spec/ui.md:126` ([UI-87]): Back closes, "in Esc's order ([CMD-28]): a menu, a sheet or dialog, the selection mode ([UI-85]), then the top screen". `docs/spec/ui.md:124` ([UI-85], changed in this range): *More*'s screen "keeps the mode, which Back from there comes back to". The code agrees with [UI-85]: `apps/app/src/state/overlays.ts:56, 59, 62` puts `SCREEN_OVERLAY` and the detail pane before `'selection mode'`. So Settings or the Trash opened from the palette in the mode also closes before the mode, which contradicts [UI-87]'s literal order.
- **Canonical:** [UI-87] lists the order as built: a menu, a sheet or dialog, the top screen, the selection mode, then on a view's list the list itself.
- **Steps:** edit [UI-87]'s sentence (and ADR 173's amendment, if it is quoted there). The order is already tested (`selection-mode.test.ts:20-35`).
- **Spec/ADR:** spec edit only.
- **Guard:** `overlays.test.ts` already holds the order. The spec's wording is for the reviewer.
- **Status:** fixed ([UI-87] and ADR 172 decision 3: the top screen before the selection mode)

#### R-295 A phone test asserts a button that doesn't exist, and a unit test's comment says the undo history isn't watched
- **Severity:** minor (priority 6, lesson 9: an assertion that can't fail; priority 4: a stale comment).
- **Evidence:** `tests/e2e/phone-selection.spec.ts:25`, `await expect(page.getByRole('button', { name: 'Add task' })).toBeHidden(); // the bar in the +'s place`. The floating + is named by its command, "New task" (`tests/e2e/support/entry.ts:32`, `packages/core/src/commands/tasks.ts:70`), and no control is named "Add task", so this passes with the + still drawn. `apps/app/src/state/menus.test.ts:120`, "the undo history isn't watched: worked out as the menu opens": since d469aa0 it is watched (`TrackedUndoStack`), and the test passes either way.
- **Canonical:** the e2e line names the + as the other phone tests do (`{ name: 'New task' }`) and is seen to fail with `FloatingAdd`'s `v-if` reverted. The comment says what the test now shows (the menu follows the history, `undo-history.ts`), or the test drops its `opened()`/`closed()` re-open and reads one computed across the undo (which is what d469aa0 promises).
- **Steps:** fix the locator and the comment. Optionally assert that the + is visible again after *Done*.
- **Spec/ADR:** none.
- **Guard:** for the reviewer (lesson 9's revert-and-watch-it-fail).
- **Status:** fixed (the + named "New task" and seen again after the mode; the menus test reads one computed across the undo)
