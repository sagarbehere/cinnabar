# Scoped review, 2026-11-02, the third (ADR 170)

Reviewed up to: `9a517a9`

**The sweep** (`perf:sweep`, run alone at `9a517a9`): **failed** in both arrangements, on bulk steps only. These steps went over 200 ms on the main thread (desktop / phone):
- *Empty trash*: 451 / 432, its undo and redo 327–359.
- *Mark processed*, *Inbox: yes / no* and *Someday: yes / no* on every task selected: 318–327, their undos and redos 215–243.
- *Complete*: 296 / 295, its undo and redo 213–231.
- *Delete*: 260 / 251, its undo and redo 274–293.

Two jobs went over their query ceilings: *Complete* at 101 and 103 queries, and *Delete* at 202. A `task.delete` job of 202 queries was also attributed to *Someday: follow*'s run. No step went over the 2 s idle bar. The flag commands are now excused by name (`WRITES_EVERY_TASK`, a0ffcee, the owner's B-96 decision). All of these failures are B-101, which is waiting for the owner's decision, so none is reported here. Nothing else went over.

Range: `c0db94f..9a517a9` (13 commits). It covers:
- B-96: `updateTasks`, `updateTasksTx`, `setPropertyValuesTx`, `liveRowsAheadTx`, with `setFlagTx` removed.
- R-348, R-349, R-350: `inTreeOrder`, `optionRowsOf`, and `keyTurn`'s `afterDropped`.
- [UI-92]: `WorkingRing`, and the toast centred by its insets.
- B-97's phone layouts: Help, the quick filter, the Trash, the drop rules, `SettingsBox`, `PhraseWords`, `ViewNotice`, `TaskRow`'s destination, the view editor's top. Also the story frames.
- B-92: `longPressAsRightClick` follows its own pointer.
- `START_OVER_MS`, and B-100's record.

R-348, R-349 and R-350 are fixed and held when I reran their sweeps:
- Only `tree.ts` groups by `parent_id` outside tests.
- No `/Enter$/` test is left on a turn.
- Only `optionRowsOf` decides between option rows and `task_prop`. Two callers adapt to it (R-356).

R-309 is half-fixed (R-352).

#### R-351 B-92's fix (a press follows only its own pointer) wasn't swept: the phone's row swipe still takes every pointer's move and lift as the finger's
- **Severity:** debt. The pointer identity is confirmed missing. The effect is a suspicion I couldn't reproduce read-only: a tap or a long-press right after another tap could be read as a swipe, and a swipe runs *Complete* or *Move to…*.
- **Evidence:**
  - `packages/ui/src/logic/long-press.ts:43-56` now remembers `pointerId`, because WebKit sends a mouse's `pointermove` at the earlier tapped point while a finger is held (58077d9's message).
  - The phone's swipe hears the same window events with no pointer check: `packages/ui/src/logic/row-press.ts:46-48` (`pointermove`, a `pointerup` taken once, `pointercancel`) and `row-press.ts:50-57`.
  - `move` feeds every move to `rowSwipe` (`swipe.ts:19-26`). The axis is decided once, at the first move past `DRAG_START_PX`. The stray move lies at the earlier tap's point, often across the row from the finger (a checkbox on the left), so it can decide `'across'` and set `offset`.
  - The lift's `end()` then runs `SWIPE_COMMANDS` (`task.toggleComplete` or `task.moveTo`, `TaskList.vue:227`) once the offset passes a third of the row.
  - A stray mouse `pointerup` would also end the swipe early (`lift` with `{ once: true }`).
  - 58077d9 carries no `Sweep:` block (CLAUDE.md rule 3). 170e9e3 extended the same fix within `long-press.ts` alone.
  - The e2e tests pass synthetic `pointerdown`/`pointerup` events (`tests/e2e/support/touch.ts:23-27`), so they can't show which handlers see WebKit's real stray move.
- **Canonical approach:**
  - Any press tracker that listens on the window keeps the `pointerId` of the press that started it, and ignores every other pointer's move, lift and cancel. This is the rule `long-press.ts` now follows.
  - In `createRowPress`, store `e.pointerId` in `down`, and in `move`, `lift` and `release` return early for any other id.
  - `press-outside.ts:22-35` should get the same check if its `up` can hear a stray lift.
  - Add a `row-press.test.ts` case modelled on B-92's: a touch press, another pointer's move far across and its lift, then the finger's lift. Nothing should swipe.
- **Guard:** the unit test above. For the class, the `Press` type could be shared: a `trackPointer(e)` helper in `press-kind.ts` that returns an `ownEvent(e)` predicate, used by `long-press.ts`, `row-press.ts` and `drag-pointer.ts`, so that a tracker that skips it is visible in review.
- **Status:** fixed (the row's press and the press outside an edit follow their pointer)

#### R-352 The view editor's narrow width is no longer one: `DropRulesEditor` adds `@container editor-main (width < 560px)`, unseen by R-309's guard, which reads a hand-written file list
- **Severity:** minor. Each query works today. The rule that R-309 closed is broken without failing, so this is a half-fixed R-309.
- **Evidence:**
  - `packages/ui/src/components/DropRulesEditor.vue:131`: `@container editor-main (width < 560px)` (B-97, 51c6f6e).
  - `packages/ui/src/logic/design.test.ts:154-158` ("the editor's narrow width is one, 720px, in each rule that narrows on it") reads only `['ViewEditor.vue', 'ViewLayout.vue']`. R-309's status says "every `@container editor-main` width is 720px", and that no longer holds.
  - The same 560px is now written in three more containers of their own: `TrashScreen.vue:164` (`trash`), `QuickFilterBar.vue:147` (`quick`) and the older `PropertySettings.vue:445` (`props`). It is also `list`'s [UI-56] width (`TaskList.vue:598`, `TaskRow.vue:348`), the only one `design.test.ts:135-143` checks. Nothing says whether these are one width ("a narrow list") or separate ones.
  - HelpScreen's new `container: help` (`HelpScreen.vue:40`) reuses the name and class of `HelpPage.vue:12-13`, whose `.help` rule is unscoped. That rule already matched HelpScreen's root, adding its font size, line height and container. So `@container help` now means "the screen" in `HelpScreen.vue:97` and "the page" in `HelpPage.vue:41` and `CreatingTasksHelp.vue:96`, depending on which element is nearer.
- **Canonical approach:**
  - A component that narrows on its own width names its own container (ADR 172 decision 4: "a component's own layout follows its width"). `DropRulesEditor` gets `container: rules / inline-size` on its list and queries `rules`, and `editor-main` keeps its one width.
  - The design test then derives the list from the files rather than from names written by hand (CLAUDE.md rule 4). It reads every component's `@container <name> (width < N)` and expects one width per container name, with `editor-main` at 720 and `list` at 560.
  - Where two containers share a width on purpose (the Trash's rows and the list's rows are both "a narrow list"), the test should say so by name.
  - HelpScreen's root takes a class and container name of its own, such as `help-screen`, so HelpPage's global `.help` no longer styles it.
- **Guard:** the derived test in `design.test.ts`, which replaces the hand-written file list.
- **Status:** fixed

#### R-353 Two components now lay out by the phone's arrangement, not their own width, which ADR 172 decision 4 rules out
- **Severity:** minor.
- **Evidence:**
  - `packages/ui/src/components/SettingsBox.vue:44-54` uses `:root[data-arrangement='phone'] .settings-box` (wraps, the button below), `> :first-child` and `.action`.
  - `packages/ui/src/components/PhraseWords.vue:44-46` uses `:root[data-arrangement='phone'] .phrase-words` (three columns), both from B-97 (170e9e3, 51c6f6e).
  - ADR 172 decision 4 (`docs/adr/172-the-phone-layout.md:15`) says "A component's own layout follows its width by a container query … never by a second component". Its consequences (`:32`) add "so no component asks the size".
  - Before the range, the arrangement attribute appeared only in the app's own layout (`styles/app.css:26,222,264`, `App.vue:524`). Every component narrowed by `@container`, as this same range does for Help, the Trash, the quick filter and the drop rules.
  - The behaviour difference: a box in a narrow Settings panel in the desktop arrangement keeps its button beside a few words. That case is a Settings panel beside its 262px list in a window just over `--phone-max-width`, or the iPad mini upright, which is desktop (D38).
  - The spelling also differs: `:root[data-arrangement=…]` here, and `[data-arrangement=…]` in `app.css`.
- **Canonical approach:** container queries on the box's own width. Give `.settings-box` (or the panel that holds it) and `.phrase-words`'s parent a container, and narrow below a width chosen for the content: the button needs its words a useful width beside it, and four words need about 4 × the longest word. Remove the arrangement selectors from both components.
- **Guard:** a stylelint `selector-disallowed-list` entry, or a `design.test.ts` check, refusing `data-arrangement` in `packages/ui/src/components/**` (ADR 172 already states the rule; this widens nothing).
- **Status:** fixed

#### R-354 `--toast-ring` copies the light theme's toast ink as a literal, so in dark it is a different colour from the ink it is meant to fade
- **Severity:** minor.
- **Evidence:**
  - `packages/ui/tokens.css:45`: `--toast-ring: rgb(251 250 247 / 30%)`, commented "its ink, faint". That is `--toast-ink`'s light value `#fbfaf7` (`:44`) written out.
  - The dark theme sets `--toast-ink: #ece9e3` (`:257`) and doesn't set `--toast-ring`, so the dark toast's ring track is faded from the light ink.
  - The file's own way of fading a colour is `color-mix` (`--scrim`, `:46` and `:258`; the shadows, `:166-167`).
  - The ring is used in `Toast.vue` (`.ring`: `--ring-track: var(--toast-ring)`, `--ring-head: var(--toast-ink)`).
- **Canonical approach:** `--toast-ring: color-mix(in srgb, var(--toast-ink) 30%, transparent)`, defined once, so both themes follow the ink.
- **Guard:** none needed beyond the change: a token derived from another can't drift. Stylelint already keeps colours inside `tokens.css`.
- **Status:** fixed

#### R-355 B-96 made one writer of a task's own fields and flags, but its claim to be the only writer isn't true, and the flag's column encoding is still written three times
- **Severity:** minor.
- **Evidence:**
  - `packages/core/src/tasks.ts:194-205`: `updateTasksTx`'s comment says "Every write of a task's own fields and flags goes through it". It encodes a flag as `value === null ? null : value ? 1 : 0` (`:202`, moved from the removed `setFlagTx`).
  - The same encoding is also written at `tasks.ts:179-180` (`createTaskTx`'s `inbox` and `someday`, with `undefined` as null) and at `move-flags.ts:68` (`settledOver`). `move-flags.ts:28` (`writtenFlags`' `column`) decodes it.
  - `moveTaskTx` writes the settled flags straight onto the row (`tasks.ts:318`, `...flags?.task`), outside `updateTasksTx`.
  - `updateTaskTx` (`tasks.ts:190-192`) is now "the tests' way to write a task's field in a step of their own". It is a product export whose only callers are tests (`tasks.test.ts`, `undo-rows.test.ts`, `tests/sync/undo.test.ts`), so knip can't flag it.
  - `docs/owners.md` has no row for writing a task's own fields and flags. B-96 created that owner, and nothing names it.
- **Canonical approach:**
  - Add one `flagColumn(v: boolean | null | undefined): 0 | 1 | null` in `move-flags.ts`, beside its decoder (rename that `column` to `flagValue`). `createTaskTx`, `settledOver` and `updateTasksTx` all use it.
  - Reword `updateTasksTx`'s comment to what holds: the edits' writer, while a move writes the settled flags with its own update (ADR 157) and a new task writes its own.
  - Move `updateTaskTx` into `testing.ts`, or have the tests call `updateTasksTx(tx, ctx, [id], patch, [])`.
  - Add `updateTasksTx`, `setStatusesTx` and `setPropertyValuesTx` to `owners.md`, in the row for "a task's own fields, flags and status written".
- **Guard:** the owners row, and a signature in `scripts/arch/signatures.ts` (the `tree-walk` kind) for `? 1 : 0` on a flag field outside `move-flags.ts`. If the second is judged too narrow to be worth a gate, the owners row alone.
- **Status:** fixed

#### R-356 `optionRowsOf` takes `undefined` to mean "didn't convert", so both of `setPropertyValueTx`'s callers write `value ?? null` to escape it
- **Severity:** minor. Both callers are right today. A third caller that forgets the `?? null` writes an unset multi-select into `task_prop` instead of clearing its rows, without failing.
- **Evidence:**
  - `packages/core/src/task-options.ts:134-138`: `optionRowsOf(type, next)` returns null for `next === undefined`. That is `writeInForm`'s convention for a value a type change orphans (`operations/properties.ts:200-203`).
  - `tasks.ts:284` (`setPropertyValueTx`) and `tasks.ts:296` (`setPropertyValuesTx`) both call `optionRowsOf(p.type, value ?? null)`. In those writes `undefined` means unset, the same as null.
  - R-349 asked for one function saying which options a value in a form writes as rows. Its contract now carries one caller's meaning of `undefined`, which the others undo by hand.
- **Canonical approach:** take the orphan case out of the value. Either `optionRowsOf(type, next)` treats `undefined` like null (`[]` for a multi-select) and `writeInForm` checks `c.next === undefined` itself before asking, or the conversion's result is typed (`{ converted: false } | { value: unknown }`) so `undefined` never carries a meaning. Then remove both `?? null`.
- **Guard:** the type. Every caller passes a plain value, and the orphan case can't be spelled as one.
- **Status:** fixed
