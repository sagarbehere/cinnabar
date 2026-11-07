# Scoped review, 2026-11-07 (ADR 170)

Reviewed up to: `346ca73`

**The sweep** (`perf:sweep`, run alone at `346ca73`, whose product code is the same as `6b7c787`): **passed** in both arrangements: desktop 122 commands, phone 125, 24.0 min. Every step over 200 ms on the main thread, or over 2 s busy, was one excused by name as writing every task (`WRITES_EVERY_TASK`, B-94/B-101). No command went over, so the sweep raises no finding of its own.

The desktop's drop from 125 (2026-11-04) to 122 is explained, not lost:
- It is *Mark processed* on a task, with its undo and redo: three steps.
- bf8bf102 (ADR 195, in this range) offers the command only while a selected task is in the Inbox. The sweep's large dataset has no task in the Inbox (`packages/core/src/seed/large.ts` sets no `inbox`), so the *a task* context (`tests/perf/sweep.spec.ts:119`, the first task of All tasks, loaded) no longer offers it.
- 1a4077e's message records the same three for the phone ("128 less Mark processed's three on a filed task"). The phone's 125 matches its rerun on 2026-11-04.
- The longer run (24.0 against 18.7 min) is the phone timing its six bulk undos and redos again (R-364).
- The command is still run, in *every task selected*, where most of the selection isn't loaded and it is offered. That is the only place it now runs, and there it is excused: see R-370.

Range: `15c9933..346ca73`. Its product commits are bf8bf102 (ADR 195), 1a4077e and 39fa3aa (R-364–R-366), e24bd6b, fa54d11, a75f826 (ADR 198, [UI-97]), 81a6e80 and 6b7c787. It covers:
- `selectionInInbox` and *Mark processed*'s `when`.
- The sweep's undo by the history's version.
- `isDrawn` and `widthWatcher`.
- The replica tests' timeouts.
- Help's wording on property keys.
- The value boxes' completion: `valueBoxCompletion`, `boxItemAt`, `CompletionList.vue`, `ValueBox.vue` and `VALUE_BOX_KEYS`.

R-364–R-366 are fixed and still hold:
- `offeredUndo` is gone. Nothing in `tests/` decides an undo from `state.toast`, and `sweepOne` reads `testing.undoVersion` (`tests/perf/sweep.spec.ts:93-101`).
- `getClientRects` is read only in `isDrawn` (`packages/ui/src/logic/row-height.ts:11`). Signature `hand-written-hidden-check` covers it. There is no other hidden check: no `offsetParent` and no zero-size test, and the one other `ResizeObserver` (`TaskList.vue:162`) asks `isDrawn`.
- `createAppState`'s exception says 65 lines, which `eslint.arch.config.js` still counts. B-28 lists it.

Help → Filter syntax now says "by its key" in both places (`packages/core/src/filter-help.ts:56`, `:90`). No other "by name" for a filter's property is left in the code or the spec. The places that are left are the quick entry's `/field`, which takes a name or a key ([CMD-37]), and the picker's.

The backlog was read first. B-120 (the Text tab and the quick filter) and B-28 are not reported again.

#### R-367 The value box reads a list's items twice: with the box grammar for the item being typed, and by a hand-written comma split for the items already there and for "the cursor inside an item"; a quoted option and a `#tag` already in the box are offered again
- **Severity:** debt (priority 1, lesson 8: a parser built for one form). [UI-97] says "items already in the box aren't offered". For two forms the box itself accepts, they are.
- **Evidence:**
  - The grammar reads a list box's items, quotes included:
    - `BoxItems`/`BoxItem` in `packages/filter/src/grammar.peggy:30-36`;
    - `readConditionValue` (`packages/filter/src/parse.ts:76`);
    - since a75f826, `boxItemAt` (`parse.ts:91-101`), for where the typed item starts.
  - `packages/core/src/completion.ts` reads the same text by `split(',')` twice:
    - `:121`, `typedItem`: `rest.split(',')[0]`, "the cursor inside an item";
    - `:154`, `others`: `(text.slice(0, item.start) + text.slice(caret)).split(',').map((t) => t.trim().toLowerCase())`. That set is compared with each item's `insert`, lower-cased (`:155`).
  - A probe of `valueBoxCompletion` at 346ca73 (`npx tsx`, outside the repo):
    - A multi-select whose options are `Low` and `Low, really`, in a list box. `"Low, really", lo` offers `["Low", "\"Low, really\""]`: the item already in the box is offered again. The split makes `"low` and `really"` of it.
    - Tags, in a list box. `#home, ho` offers `["home", "homework"]`: `#home` is in the box, and [UI-97] ignores a leading `#` when matching (`completion.ts:129`), but `others` compares `#home` with `home`. `home, ho` correctly offers only `homework`.
  - The unit tests (`packages/core/src/completion.test.ts:66-75`) cover a quoted item only for where the typed item starts (`'"a, b", ho'`), not for the items already in the box.
- **Canonical approach:**
  - The box grammar is the one reader of a list box's items.
  - `packages/filter/src/parse.ts` exports them with their places (for example `boxItems(text): { v, kind, from, to }[] | null`, from `BoxItems` with `location()`). `boxItemAt` becomes the last of them before the caret, and "the cursor inside an item" is the caret inside one's `[from, to)`.
  - `valueBoxCompletion` decides "already in the box" by the value each item reads as, not by its text: for tags, `normalizeTag(v)`; for options, the option id the box resolves it to, as `readConditionValue` resolves it, so `id:"a"` and `Low` name the same option. `completion.ts` then has no `split(',')`.
- **Guard:** unit tests of the two cases above (a quoted option with a comma, and a `#tag` already in the box), each failing on 346ca73. A signature isn't worth adding for one file.
- **Status:** done, 2026-11-07 (e86daae, 54c1681): `readBoxItems` in filter reads a list box (replacing `boxItemAt`); "already in the box" compares values; the typed item is read up to the cursor (review F1 of e86daae); B-121 for [PROP-20]'s own comma split

#### R-368 ValueBox copies EntryField's completion-list machinery: the open list following what is shown, placing it, revealing the highlighted item on the key path, and putting the caret back after a take; only the markup moved into CompletionList
- **Severity:** debt (priority 1 and 3; CLAUDE.md rule 1, "extend its owner, never copy it"). Two copies already, and B-120 (the Text tab, the quick filter) will need a third.
- **Evidence:**
  - Following what is shown while the list is open: `followShown(window.visualViewport, …, { win: window, ignore })`, with the list's own scroll ignored. It is in `packages/ui/src/components/EntryField.vue:209-219` and in `packages/ui/src/components/ValueBox.vue:29-37`. Only `apps/app/src/keyboard.ts:25` uses `followShown` otherwise.
  - Placing the list: a `watch([...], async () => { await nextTick(); … listPlacement({ anchorLeft, row, viewport: shownFrom(shown(), document.documentElement), contentHeight: list…scrollHeight }) }, { flush: 'post' })`. It is in `EntryField.vue:220-235` and in `ValueBox.vue:38-45`. Only the anchor differs: the word in the mirror (with `wordLine`), or the box.
  - Revealing on the key path, which owners row 78 and R-346 name as EntryField's own rule: the `reveals` counter, the watch that scrolls `completionItemId(…, active)` into view, and the move that bumps it. It is in `EntryField.vue:197-201` and `:314-318`, and in `ValueBox.vue:72-81`.
  - A take: replace `[start, end)` with `insert`, `await nextTick()`, focus, `setSelectionRange(at, at)`, `syncCaret()`. It is in `EntryField.vue:244-256` and in `ValueBox.vue:58-69`. `syncCaret` and `onInput`'s `dismissed = false` are also written in both (`EntryField.vue:259-277`, `ValueBox.vue:47-56`).
  - ADR 198 decision 5 says EntryField "keeps its own placement and keys". The anchor and the keymaps do differ. The follow, the placement watch, the reveal and the caret's return don't. A fix to one, such as R-275's or B-71's, would have to be found and made in the other.
- **Canonical approach:**
  - One composable beside `CompletionList.vue`, in `packages/ui/src/logic` (for example `useCompletionList`). It owns `active`, the reveal on the key path, `listPos` with the follow and the placement watch, and `take(item)` with the caret's return.
  - It takes what each box decides: the anchor's rectangle (`() => { left, row }`), the extra triggers (EntryField's `scroll`), and where the highlight starts (EntryField's 0, ValueBox's −1, ADR 198 decision 3).
  - EntryField and ValueBox keep their keymaps and what they draw. `completionItemId`, `valueBoxCompletionAt` and `LIMIT` move with it out of `quick-entry.ts` (see R-372).
  - ADR 198 decision 5's sentence is amended to say what EntryField keeps: its anchor and its keys.
- **Guard:** a signature `completion-list-follow`: `followShown\(window\.visualViewport` in `packages/ui/src` outside the composable. Its caught case is ValueBox's line and its passed case is the composable's.
- **Status:** done, 2026-11-07 (c18a507): `useCompletionList` in `packages/ui/src/logic/completion-list.ts`; ADR 198 decision 5 amended; signature `completion-list-follow`

#### R-369 e24bd6b gave every replica test 30 s through the harness, but `tests/sync/sync-status.test.ts` opens real replicas through a relay without the harness and waits up to 10 s under the unit project's 5 s; the 30 s is written three times
- **Severity:** minor (priority 1 and 3, lesson 1: the class fixed only where it was named).
- **Evidence:**
  - e24bd6b's message names the class: "every replica test's 4 s settle under the unit project's 5 s timeout". The fix is `vi.setConfig({ testTimeout: REPLICA_TEST_MS })` in `tests/sync/harness.ts:19-20`, which reaches only the files that import the harness.
  - `tests/sync/sync-status.test.ts` imports `openEvoluNode` and `startTestRelay` (`:8`, `:10`), not the harness. It waits with `WAIT_MS = 10_000` (`:15`, used at `:36-38`, `:60-62`, `:98-100`) in `it(…)` calls that have no timeout (`:47`, `:72`, `:83`, `:105`). It is under `UNIT_TEST_GLOBS` (`scripts/lib/paths.ts:113`) and calls no `testCore`, so it runs in the unit project at vitest's 5 s.
  - Under the load e24bd6b measured (load average about 14), its own message ("no synced status within 10000 ms") can never show. The test times out first with "Test timed out in 5000ms": the R-337/B-65 class the harness's comment cites.
  - The 30 s is written in three places: `vitest.config.ts:32` (the evolu project), `:40` (a slow machine) and `tests/sync/harness.ts:19`, whose comment says it copies the evolu project's.
- **Canonical approach:**
  - A replica test's time is set by where the file is, not by what it imports. `vitest.config.ts` gives `tests/sync/**` (the unit project's share of it) the replica timeout, as it gives the evolu project its own, from one exported constant (for example `REPLICA_TEST_MS` in `scripts/lib/paths.ts` beside the globs, or a `tests/sync/timeouts.ts`).
  - The harness's `setConfig` goes. `SETTLE_MS` and `sync-status`'s `WAIT_MS` are derived from the constant, so each stays under it.
- **Guard:** the project setting is the guard: a new file in `tests/sync` gets the timeout without remembering to import anything.
- **Status:** done, 2026-11-07 (c9e2d7c): `tests/sync/**` is the `sync` project with `REPLICA_TEST_MS` (scripts/lib/paths.ts), used by the evolu project and a slow machine too; the waits derived from it

#### R-370 Since ADR 195, the sweep times *Mark processed* only where it excuses it: the large dataset has no task in the Inbox, so no unexcused context offers the command, and `notRun` can't tell
- **Severity:** minor (priority 6: a guard that measures less than it reports, and nothing fails; R-364's class).
- **Evidence:**
  - `seedLarge` (`packages/core/src/seed/large.ts`) gives no task `inbox`. The *a task* context selects All tasks' first task (`tests/perf/sweep.spec.ts:119`, `toAllTasks(page, true)`). That task is loaded and filed, so `selectionInInbox` is `false` (`packages/core/src/commands/flags.ts:18-25`) and `when` hides the command (`flags.ts:33`).
  - It is offered only in *every task selected* (`sweep.spec.ts:146`, `atScale`), where most of the selection isn't loaded (unknown, so offered: ADR 195 decision 2). There it is in `WRITES_EVERY_TASK` (`:35`), so its main-thread and busy limits are both excused (`:220-224`, `:239-240`).
  - `notRun` (`:230-231`) checks only that each command ran somewhere. A command whose only run is excused passes it, so a regression in *Mark processed* on one task in the Inbox, the case ADR 195 is for, passes unseen. Before bf8bf102 it was timed unexcused on *a task* (a filed task, so writing nothing, but judged).
- **Canonical approach:**
  - The large dataset holds some tasks in the Inbox, as a real account does. `seedLarge` gives a share of top-level tasks `inbox: true` with no date and no tags, so the Inbox view lists them.
  - A context *a task in the Inbox* (the Inbox view, its first task selected) times the commands offered only there, judged.
  - So *Mark processed* is timed on one Inbox task with the limits, and at scale excused, as *Inbox: yes* is.
- **Guard:** derived from the run: a soft check that every command in `WRITES_EVERY_TASK` also ran at least once in a context that doesn't excuse it, or is named with a reason, as `NOT_REACHED` names its own.
- **Status:** done, 2026-11-07 (c9e2d7c): a context *a task in the Inbox*; a soft check that each WRITES_EVERY_TASK command is also timed unexcused; the sweep rerun alone passed (desktop 125, phone 128, 24.2 min)

#### R-371 Suspicion: on the phone the value box's list has no touch path to close it; it closes only on Esc, a take, or the box losing focus, and iOS moves no focus on a tap on empty space
- **Severity:** minor (priority 5; CLAUDE.md's fixed point, ADR 173: every action has a touch path). This is a suspicion from the code. It was not tried on an iPhone, and the sweep and the e2e tests drive the desktop's keys.
- **Evidence:**
  - `ValueBox.vue` closes its list by `dismissed` (`close`, Esc, `:93`; a take, `:64`) or by `caret = -1` on blur (`:114`). It has no press-outside handling.
  - `packages/ui/src/logic/press-outside.ts:1-3` records the platform fact this rests on: "iOS moves no focus at a tap on empty space, so a field there is never blurred". That is why the entry ends on a press outside (`usePressOutside`), and on the phone closes as a layer does (`useEntryPressOutside`, `:76-79`, B-118). ChipChooser and ContextMenu use `useDismissOnPressOutside` for their popovers (`ChipChooser.vue:34`, `ContextMenu.vue:73`).
  - [UI-97] names only Esc for closing the list. A phone has no Esc key, so on the phone the list stays over the editor's next rows until an item is taken or another field is tapped.
- **Canonical approach:** close the list on a press outside it and its box. Use `useDismissOnPressOutside(() => completion open, () => (dismissed = true), (el) => el === input || inCompletionList(el))` while a finger is the pointer, as the entry's phone path does, and name the touch path in [UI-97]. Confirm the suspicion first on the iPhone, or in WebKit with `hasTouch` (a tap on the editor's empty space, then whether the listbox is still there).
- **Guard:** an e2e test in the phone project: type `ho` into a tags box, tap empty space in the editor, and expect the listbox gone.
- **Status:** done, 2026-11-07 (c18a507, a94da6e): confirmed in the phone project, then fixed: a press outside closes the list as a blur does (`usePressOutside`), a tap back in opens it again; [UI-97] names it; a @phone test

#### R-372 Three descriptions still say the completion list is the quick entry's alone: the `entry-field` key layer, owners row 78, and `quick-entry.ts`, which now also holds the value box's rows and the list's item ids
- **Severity:** minor (priority 4: comments that no longer describe the code).
- **Evidence:**
  - `packages/ui/src/logic/keymap.ts:57-60`: "`entry-field` is the quick-entry text (its completion list and tints, [CMD-43], [UI-70]), inside the row editor or the entry row". ValueBox binds `VALUE_BOX_KEYS` in that layer (`ValueBox.vue:88`), inside the view editor. ADR 198's consequence says so ("in the `entry-field` layer, inner to the view editor's own").
  - `docs/owners.md:78`: "EntryField's completions reveal on their own key path". ValueBox does too (`ValueBox.vue:72-81`). a75f826 updated the same sentence in `chosen-by-pointer.ts:6` but not the owners row.
  - `packages/ui/src/logic/quick-entry.ts:1`: "Quick entry in the entry row: the summary line and the completion lists". It now holds `completionItemId` (`:136`), which `CompletionList.vue` imports for every list, and `valueBoxCompletionAt` (`:139-142`), which is not quick entry. Owners row 34 names `CompletionList.vue` but not where its rows and ids are made.
- **Canonical approach:**
  - The layer's comment names both users: a text box with its own completion list, the entry's or a value box's.
  - Owners row 78 names ValueBox beside EntryField, or the composable if R-368 lands first.
  - `completionItemId`, `valueBoxCompletionAt` and `LIMIT` move to a `logic/completion-list.ts` beside `CompletionList.vue` (with R-368), and owners row 34 names it.
- **Guard:** none worth a gate. This is the reviewer's item, and R-368's move makes the file names say it.
- **Status:** done, 2026-11-07 (c18a507): the rows, ids and `valueBoxCompletionAt` in `completion-list.ts`; the `entry-field` layer's comment, CompletionList's and owners rows 34 and 78 name both boxes
