# Progress and handoff

Where development stands, what is waiting on whom, and what to do next. Keep this file current: update it at the end of every session that changes the state below. The rules themselves live in `spec/`, the reasons in `adr/`; this file only says where we are.

_Last updated: 2026-09-30, evening of day 4 of daily use. Day 4 brought: a ⌘K palette of runnable commands, with views and tasks once you type ([CMD-31]); a Trash and a Help screen (ADR 033); "Do date" instead of "When"; Settings reworked (real import buttons, Views as a list and a panel, "Yours"/"Built-in" headings, fixed tabs, the editor returning to Settings); the open-subtasks chip's "· N in this view" tooltip; no SQL tab, `sql:"…"` with `:today` (ADR 034); instant completing (ADR 036); ADR 035 (times of day, for Phase 4); ADR back-links made consistent; tags typed several at once, clickable, and managed in Settings → Tags (ADR 038). Every ADR up to 038 is accepted._

## Phases

| Phase | State |
|---|---|
| 0 — Bootstrap and Evolu spike | **Done.** All six gates passed (ADR 014); G3 checked on the owner's iPhone as a PWA. |
| 1 — Core and filter, no UI | **Done.** `phase:exit` passed. Perf budget met (open a view ≈ 66 ms, re-query while typing ≈ 32 ms, measured 2026-09-28; baseline in `tests/perf/baseline.json`, budget 100 / 50 ms). |
| 2 — macOS app: list, detail, keyboard | **Done.** Keyboard-only E2E, Histoire stories and visual snapshots for every component; the macOS `.app` builds and runs. |
| 3 — Views, drag and drop, properties settings | **Code complete; in the owner's daily-use period** (see below). `docs/status.json` = `{"phase": 3}`. |
| 4 — VPS relay and Hermes agent | Not started. |
| 5 — iPhone (PWA) | Not started. |
| 6 — Recurrence and notifications | Not started. |

## Phase 3: what's done

The base: the view editor (Builder and Text tabs since ADR 034, display settings, drop/add rules with checks, live preview); Settings (General, Views, Properties, Data; Help and the Trash have their own screens since ADR 033); sidebar views and groups; drag and drop onto the list and the sidebar.

Changes from the owner's daily use, all spec-first and accepted. Day 1 (2026-09-27): ADR 019 (the Inbox is a flag; Today includes due and deadline; leaving tasks linger) and ADR 020 (inherited fields; plain-filter Inbox, Anytime, Someday; All tasks). Day 2 (2026-09-28), by theme:

- **Lingering** (a task that stops matching stays in place with a countdown ring, then leaves):
  - edits linger too, marked "→ destination" ([UI-46], ADR 021); the countdown pauses only while the task is being edited, not while selected ([UI-17]);
  - **5 seconds** (ADR 025), defined once: `LINGER_MS` in `packages/ui/src/logic/timing.ts` (a design test rejects a duration written as a number elsewhere);
  - every edit lingers, not just the first: "did this command change data?" uses `UndoStack.version` (a counter), not the top undo label ([CMD-15]; bug pattern J);
  - a task leaving a date group stays under its heading while it counts down (`Linger.group` → `lingeringGroups` in core `display.ts`).
- **The selection and the detail pane:**
  - when a selected task leaves the list, the pane closes and the next row is selected ([UI-48], owner chose closing);
  - several selected tasks: the pane becomes a bulk panel with shared values or "Mixed" ([UI-51], `BulkPane.vue`), opened with Space, "N selected" in the header ([UI-49]) or a double-click inside the selection ([UI-55]); tags and multi-select options toggle across all ([CMD-25]); completing a mixed selection completes the open ones ([CMD-26]);
  - look: each selected row has its own highlight, 2px apart, 3px corners where they meet (owner chose option A, [UI-54]); no text selection in the list; the keyboard cursor's outline shows only while the keyboard is used ([UI-31]); dark-mode highlight `#26324a`.
- **Creating, deleting, keys:**
  - `⌫` deletes ("Delete task") with a descriptive Undo toast ([CMD-23]); `⌘A` / `Esc` ([CMD-24]); `N` new task below, `⌘N` new top-level, `⇧N` subtask ([CMD-22], [CMD-19]);
  - right-click menu ([UI-50]): New subtask, Move to…, Pin as view, Delete task; with several selected, Move to… and Delete N tasks (owner's choice, 2026-09-29). "New task below" left the menu: where the task appears follows the view's sort ([CMD-29]), so `N` is now titled "New task at this level" ([CMD-22]). The list's button says "New task", not "New to-do";
  - **inline entry** replaces the new-task dialog ([CMD-27], [UI-52]): Enter adds the task and finishes, ⇧Enter adds it and opens the next row (ADR 026; a hint shows once a title is typed, owner chose D), Tab/⇧Tab for the level (Tab nests under the task just entered), Esc ends; the selection never moves. The entry row sits where its task will appear ([CMD-29]); `⇧N` starts directly below the parent as its first subtask;
  - keys typed into a text field only edit the text; Esc acts on the innermost thing ([CMD-28]).
- **Views and hierarchy:**
  - views show only what their filter matches: the "Show N completed" row is gone (ADR 023); parents show the number of open tasks below them at all levels ([UI-10]); the header shows the view's task count ([UI-04]);
  - grouping by date keeps the view's hierarchy mode: a parent repeats, dimmed, in each day group; flat mode shows no parents, only a "↳" hint ([FILT-14], [FILT-15]); dimmed rows are quieter ([UI-43]);
  - field sorts have "Sort subtasks too" (on by default, off for the Inbox) ([VIEW-11]);
  - a view that needs repair (refers to a deleted property) no longer freezes the list ([PROP-18]).
Day 3 (2026-09-29), by theme (the menu and "New task" changes above are also from day 3):

- **Pinned views** (2026-09-29): "Pin as view" makes `open & under:<task>` ([VIEW-05], owner's choice; before, done tasks showed too). The view editor's drop-rule check skips the pinned task and its ancestors, and inferred rules show "Parent" with the task's title ([DROP-08]).
- **Sidebar menu** (2026-09-29): right-clicking a view opens it and shows Edit view… / (Reset view to default, for built-ins) / Unpin from sidebar / Delete view ([UI-57]); new commands `view.unpin` and `view.pin` ([VIEW-16]). Settings → Views ([UI-58]) lists every view, pinned or not, and runs the same commands on the chosen view (`runOnView` in the store); since day 4 it's a list and a panel (below).
- **Quick filter** (ADR 030, accepted 2026-09-29, option B): `F` or the header's list-filter button opens a bar under the header; the list shows the view's filter AND the typed one ([UI-59]). `readQuickFilter` in core decides filter / title words / not yet; `state.quick` and `shownFilter()` in the store (used for the outline and for lingering); tasks narrowed away linger as "→ hidden by the quick filter". The filter pill no longer opens the editor ([UI-04]). Help ([UI-60]; since day 4 its own screen, not in Settings): Filter syntax (`FILTER_HELP` in core `filter-help.ts`, every code checked by a test) and Keyboard shortcuts (`shortcutSheet()` in core, from the registry); the quick filter's "Syntax" and ⌘K open Filter syntax in the right-hand pane (`state.helpPane`); `?` opens Help → Keyboard shortcuts. Key hints ([UI-61]): tooltips via `useKeyHint()` (ui `logic/key-hints.ts`), keys provided by App from the registry (`keys:…` for non-command keys). Note: `P1` alone is not a filter (it's `priority = P1`).
- **Built-in views** (ADR 031, 032, 2026-09-29): This week is no longer a built-in. Built-ins can be unpinned and deleted like any view; "Restore built-in views" (`restoreBuiltinViewsTx`) brings them back. A built-in row the app no longer seeds becomes an ordinary view (`retireOldBuiltinViews`, on every load/refresh). ⌘ numbers after Upcoming moved up one (Anytime ⌘4 … All tasks ⌘7). [DATA-36] was withdrawn.
- **Data:** tasks are open or done, no cancelled (ADR 024; the conversion of old `cancelled` values was removed by ADR 037). The import toast counts tasks, views and properties, not rows ([EXP-06], 2026-09-29).
- **Dates:** the date pickers have a month calendar (ADR 022, [UI-47]); typed dates are all or nothing and understand "day after tomorrow", "last fri" ([CMD-21]).
- **Layout:** the filter pill wraps under the title in a narrow window ([UI-04]); custom properties appear by name in the editor's field lists ([UI-21]); long titles wrap instead of being cut off, with the checkbox and chips level with the first line (owner chose option B, [UI-56]); in a list narrower than 560px the chips move under the title (owner chose N3; 2026-09-28).
Day 4 (2026-09-30):

- **Command palette** ([CMD-31], owner's design): with nothing typed, only commands that run as they are. Commands that need arguments carry `palette: false`, and `add()` in `defaults.ts` refuses to compile one without it; navigation keys and `view.jump.N` are wrapped in `keyOnly()`. `registry.forPalette(ctx)` is the list. Typing adds matching views (with their ⌘ number, `jumpKey()`) and tasks, as `searchOnly` picker items; sections in the order Commands, Views, Tasks; `PickerDialog`'s `limit` (50) is now per section (it was total, so the commands pushed all but one task out).
- **Trash and Help** (ADR 033, accepted 2026-09-30): deleted tasks go to a Trash (footer icon with a grey count badge, ⌘K "Trash"); Restore (`R`), Delete forever (`⌫`), Empty trash, all undoable ([TREE-16], [TREE-17], [UI-62], [UI-63], [CMD-32]). "Delete forever" sets `purged_at`; nothing is blanked or erased, because Evolu keeps every value in its history and has no per-row erasure (discussed with the owner: blanking was rejected as pointless). Help left Settings for its own screen with vertical tabs ([UI-60]). Owner's choices: footer icons (option C), a numbered badge, no dragging onto the Trash, no self-emptying yet, the sidebar's scrolling unchanged.
- **"Do date"** (2026-09-30, owner's choice): the do date's label in the detail pane, bulk pane and its picker, instead of "When" (a recorded deviation from `paper-today-desktop`). Also discussed and left as is: the bulk pane doesn't open by itself when several tasks are selected (it would narrow the list mid-selection; an open pane already follows the selection).
- **Settings** (2026-09-30): Data's imports have real "Choose file…" buttons; Properties lists yours before the built-in fields, like Views ([PROP-19], a recorded deviation from `paper-properties`); both use the headings "Yours" and "Built-in" ([UI-58]). Settings → Views is a list and a panel like Properties, with the filter only in the panel and Reset/Delete asking once more ([UI-58], owner's choice after a render); its "Edit view…" and "New view" return to it after Save, Cancel or Esc (`editor.returnTo`). The Settings title always says "Settings", with the tabs on their own line under it, so they don't move between sections ([UI-64], the owner's layout).
- **The open-subtasks chip** (2026-09-30, owner's choice, option 2 of 3): the number is unchanged (ADR 023), but its tooltip adds "· N in this view" when the view shows fewer ([UI-10]; `Outline.shownBelow` from `displayOutline`). Prompted by the Inbox showing 11 tasks next to a parent's 12.
- **Filters and SQL** (ADR 034, accepted 2026-09-30): the SQL tab is gone. "Show SQL" under the Text tab shows the compiled SQL read-only ([UI-41]); raw SQL is `sql:"…"` in the text, and fragments may use `:today` … `:end_of_month`, bound as parameters at compile time (`bindDateNames` in filter `compile.ts`, validated in `checkReadOnlySql`, [FILT-19]); Help → Filter syntax has an SQL section. Why: an edited SQL tab froze relative dates. Date comparisons compile to half-open ranges, so `do > today` shows as `do_date >= <tomorrow>` (the owner asked; it's not a timezone issue).
- **Completing is instant** (ADR 036, accepted 2026-09-30): no countdown for completed or reopened tasks, a named Undo toast ("Completed “X” and N subtasks"), the ring only for created and edited tasks ([CMD-33], [UI-17]). A same-spot checkbox click within `CLICK_GUARD_MS` (500 ms, ui `timing.ts`) after a row leaves is ignored (`toggleFromList` in `App.vue`, `justShifted()` in the store). Why: the owner caught themselves waiting for the ring.
- **Tags** (ADR 038, accepted 2026-09-30 in conversation; the owner asked how tags work): a tag is one word ([DATA-38]; `tagProblem()` in core `tasks.ts`, checked in `addTagTx` unless that tag already exists, so older multi-word tags keep working). The tag picker ([CMD-34]) ranks its own list through `PickerDialog`'s new `search` prop (`tagPickerItems()` in ui `logic/tags.ts`): exact, prefix, contains, "Create" last; several words make one "Add #a #b" item (`task.setTags {add}`, never removes). Tag chips are buttons ([UI-66]; `Chip` emits `tag`, `@click.stop`) that run `tag.show`, which opens All tasks (or the open view if All tasks is deleted) with the quick filter set directly (`showTag()` in the store; not through `quick.type`, which waits on the command queue and deadlocked). The quick-filter field doesn't take the focus then (`focus: 0`). ⌘K "Show tag…" ([CMD-35]). Settings → Tags ([UI-65], `TagSettings.vue`, core `tags.ts`: `tagUsage`, `renameTagTx` (merges), `deleteTagTx`, `viewsMentioningTag`). The owner's choices: space and comma separate; clicking goes to All tasks; views are never rewritten; no "similar tag" hints. Found on the way: the fixture and the large dataset wrote rows without `isDeleted`, so Undo of a tag removal did nothing in the E2E app (Evolu doesn't store `null` there); both now write `isDeleted: 0` like the app (guard in `tests/integration/fixture.test.ts`), and `Tx`'s inverse restores a missing `isDeleted` as 0.
- **Leaving a screen from the sidebar** ([UI-67], owner's report and choice, 2026-09-30): a sidebar view click closes Settings or the view editor too (Help and the Trash already closed), via `openFromSidebar()` in the store. The editor reports unsaved changes (`dirty`, including text or rules that don't parse yet); with some, it asks in place of Save/Cancel (`editor.leaving`, `editorLeave` in the store), "Keep editing" focused, `Esc` = keep editing. Keys like ⌘1 still do nothing while Settings, Help or the editor is open (unchanged).
- **Robustness from the bug review** (see "Bug patterns" below): a refresh never discards what the user is in the middle of ([UI-53]); the picker's Enter always picks the top match; siblings are drawn in stored order-key order.

**Checks now (2026-09-30, evening of day 4, after ADR 038 and [UI-67]):** `npm run verify` passes (295 unit tests, 278 E2E tests in Chromium and WebKit, 65 visual snapshots); spec:check: 274 spec IDs, 237 tested, 13 manual, 24 scheduled for later phases. The macOS app is rebuilt.

## Where the newer mechanisms live

Not obvious from the spec; read these before changing the list:

- **Row keys** (`packages/ui/src/logic/rows.ts`): a task row's key is its id, or `<id>@<group>` in date groups, because a parent can appear in several day groups. `taskOfKey`, `domIdOfKey`. The keyboard cursor (`state.activeId`) is a row key; the selection holds task ids. `keyFor()` in the store resolves either.
- **The entry row** (`apps/app/src/store.ts`, "continuous entry"): `state.entry = { parent, place: 'first' | 'last' | { after }, fallback, previous }`; `placeFor()` decides the place from the view's sort; `entry.submit` runs the create commands as if the anchor task were selected (`runNow`'s `selection` argument), queued like Tab so a fast Enter–Tab–Enter reads the row's place in order. `TaskList.vue` draws it as an extra `entry` row.
- **Row heights** ([UI-56]): rows are measured (`measure` in `TaskList.vue`, the virtualizer's `measureElement`), because wrapped titles make them taller. In `TaskRow.vue` everything but the title sits in a `.cell` one `--row-h` tall; the title, badges and chips share a `.body`, which wraps the chips under the title under `@container list (width < 560px)` (the container is `.tree` in `TaskList.vue`). The title has a minimum width and the chips a matching maximum, so the title gives way first. A measured row settles a frame after it changes size, so E2E checks of positions or highlights should wait (`expect.poll`), not read once.
- **Lingering** (`store.ts`, "tasks that stop matching"): `lingerIfLeft` after edits, `lingerIfElsewhere` for new tasks, `destinationsOf` for "→ View · date"; `followList()` handles a selected task leaving the list ([UI-48]). The only linger kind is `'moved'`: completing never lingers (ADR 036, [CMD-33]). The toggle-complete toast is built in core (`task.toggleComplete` in `defaults.ts`).
- **Click guard** ([CMD-33]): `loadOutline` stamps `rowLeftAt` when a row leaves the *same* view's list (switching views doesn't count); `justShifted()` is true for `CLICK_GUARD_MS` (500 ms, ui `timing.ts`). `toggleFromList` in `App.vue` ignores a list checkbox click only when it's also at the same spot (< 6 px) as the previous one.
- **Command palette** ([CMD-31]): `registry.forPalette(ctx)`; a command that needs arguments must carry `palette: false` (the `add()` in `defaults.ts` won't compile otherwise); plain navigation keys are wrapped in `keyOnly()`. In `PickerDialog`, `searchOnly` items (views, tasks) appear only once something is typed, and `limit` is per section.
- **Open-subtasks chip** ([UI-10]): `displayOutline` returns `shownBelow` (per task, the open matching tasks below it); the store passes it to `rowChips`, which adds "· N in this view" to the label only when N is smaller.
- **Raw SQL in filters** ([FILT-19], ADR 034): `checkReadOnlySql` (filter `validate.ts`) accepts `:today` … `:end_of_month` and nothing else as parameters; `bindDateNames` (filter `compile.ts`) turns them into bound dates. The editor's "Show SQL" uses `sqlText()` (ui `logic/editor.ts`), which writes the parameters in for reading only.
- **Drafts vs refreshes** ([UI-53]): components reset local state only when the *id* changes and never overwrite a focused field (`DetailPane`, `PropertyEditor`, `PropertySettings`).
- **Keys:** `App.vue`'s `onKey` ignores events from inside `[role=menu]` and `[role=dialog]`; components that handle Enter/Esc/Tab stop them.
- **Quick filter** ([UI-59]): `state.quick = { text, applied, note, why, focus }`; `shownFilter(v)` is the view's filter AND `applied`, and is what the outline and the lingering checks use (never `v.filter` directly for "is it in the list"). `quick.type()` queues its refresh on the command queue, so a fast `↓` after typing acts on the narrowed list (bug pattern D). Leaving the view clears it (`selectView`).
- **Help** ([UI-60]): its own screen, `HelpScreen` (`state.screen === 'help'`, `state.helpPage`); the right-hand pane shows `HelpPane` when `state.helpPane === 'syntax'` and no task details are open (opening details clears it; Esc in the list closes it). The page content is data in core: `FILTER_HELP` / `FILTER_HELP_NOTES` (`filter-help.ts`, each code checked by `filter-help.test.ts`) and `shortcutSheet(registry)` (`commands/shortcut-sheet.ts`, which puts any command it doesn't group under "Changing tasks" or "Other", so no key is ever left out). `?` and the footer's Help icon open the screen (`openHelp`).
- **Key hints** ([UI-61]): `useKeyHint()` in `packages/ui/src/logic/key-hints.ts` → `hint(label, commandId)` gives "Label (key)". App provides `KEY_OF` from the registry; `keys:Mod+Enter` formats a key that isn't a command. New clickable controls with a key should use it; `tests/e2e/key-hints.spec.ts` checks the main ones. Sidebar views get their ⌘1–9 from `jumpKey()` in the store.
- **Trash** ([UI-63], ADR 033): core `listTrash` / `trashedBranch` / `restoreTaskTx` / `purgeTaskTx` / `emptyTrashTx` in `tasks.ts`; a "branch" is a deleted task plus the subtasks with the *same* `deleted_at`. The store's `state.screen === 'trash'` shows `TrashScreen`; `state.trash = { items, selected }` (reloaded on every refresh, also for the badge). While it's open, `context()` has `trash: { selected }` and an empty selection, `runKey` lets only `TRASH_KEYS` through, and `runNow` leaves the Trash (or Help) first for any command that doesn't `staysOnScreen`. Exports leave out purged tasks ([EXP-05]).
- **Views from Settings** ([UI-58]): `ViewSettings.vue` (list and panel, like `PropertySettings.vue`), inside `SettingsScreen`; the selection is `state.settings.selectedViewId` (falls back to the first view). `runOnView(viewId, commandId)` runs a view command as if that view were open (`runNow`'s `onView` argument), so `when` checks and Undo work unchanged. "Edit view…" and "New view" open the editor with `returnTo: 'settings'` (`openViewEditor`'s third argument); `closeScreen()` then goes back to Settings → Views, and `saveView` selects the saved view there.
- **Built-in views** ([VIEW-02], ADR 032): nothing may assume a built-in exists (they can be deleted); the fallback view is Today, else the first view left. `ensureBuiltinViews` creates only missing rows (a deleted row counts as present); `restoreBuiltinViewsTx` undeletes; `retireOldBuiltinViews` runs on load and refresh.

## Waiting on the owner

1. **Two weeks of daily use of the macOS app** (a Phase 3 exit criterion), which started 2026-09-27 (so until about 2026-10-11). The owner reports bugs and design issues as they come; fix them before Phase 4.

Done: the owner deleted their old This week view (2026-09-30). "Drop behavior matches the mocks" (the other manual Phase 3 exit criterion) was confirmed by the owner on 2026-09-29; the owner's data was moved into the renamed app by export and import on 2026-09-29 (the toast's "12 updated" were the new account's own built-in views and settings rows, replaced by the file's per [EXP-02]).

## The owner's own open notes (seen in their task list, not yet discussed)

The owner keeps notes about the app as tasks under "CM-Todo development". Seen in screenshots on 2026-09-28; raise them when the owner wants to go through them:

- ~~Delete in the ⌘K palette doesn't show its shortcut~~ Resolved 2026-09-29: it shows ⌫, but is listed only while a task is selected; renamed "Delete task".
- ~~"Deleting a task via ⌘K makes it disappear immediately? Do we need a Trash bin?"~~ Resolved 2026-09-30: the Trash (ADR 033).
- ~~How do new users discover keyboard shortcuts?~~ Resolved 2026-09-29: Settings → Help → Keyboard shortcuts (`?`), key hints in every tooltip, keys in menus and ⌘K ([UI-60], [UI-61]).
- ~~"Do we need the SQL tab when specifying filters?"~~ Resolved 2026-09-30: no (ADR 034); raw SQL is written as `sql:"…"` in the text, with `:today` and the other date names ([FILT-19]).
- ~~Whether the Inbox should stay newest-first~~ Resolved 2026-09-30: yes, as seeded (`INBOX_SORT`: created ↓, subtasks in their own order).
- ~~Remove the older one-time migrations before Phase 4~~ Done 2026-09-30 at the owner's request: ADR 037 (accepted) withdraws DATA-29, DATA-32, DATA-33 and DATA-34; `migrations.ts` is gone. Exports from before 2026-09-29 no longer import cleanly (accepted).
- **Floating "New task" button: deferred** (2026-09-29). The button is at the end of the list, so a long list hides it. Tried and rejected: a floating circle or pill bottom-right (covers chips), bottom centre (covers rows, collides with the Undo toast), a quiet pill, a circle in the header, a bottom bar. The owner's constraints: nothing may cover tasks or chips, and nothing may move when a toast appears; the owner liked the round button's look best. Don't re-propose these; revisit with the phone work (Phase 5).

## Things to watch in daily use

Known consequences of the current design; documented, not bugs, but likely sources of the next feedback:

- **Lingering after edits ([UI-46]):** every edit that takes a task out of the view keeps it in place for 5 seconds, even while it stays selected (ADR 025's "revisit if"). Completing no longer lingers (ADR 036).
- **Inherited dates:** subtasks inherit a parent's due date and deadline, so on the parent's due day the whole open branch shows in Today.
- **Dragging an Inbox task to Anytime doesn't file it** (it already matches Anytime); `E`, a tag, a do date or Someday files it ([VIEW-12]).
- **Removing a task's only date or tag** sends it back to the Inbox if it was never marked processed.
- **Dropping a tagged or dated task on the Inbox** clears its tags and do date (shown in the toast; Undo reverts it).
- **A single click inside a multi-selection** waits 0.3 s before selecting just that task, to allow a double-click ([UI-55]).
- **Deleting a built-in view** (ADR 032) deletes no tasks; deleting the Inbox view means captures show only in Anytime and All tasks until "Restore built-in views". No special case for the Inbox (owner's call).
- **The quick filter:** `P1` alone searches titles (the filter is `priority = P1`); `open`, `done`, `inbox`, `someday` alone are filters, not title words. Leaving the view clears it.
- **⌘ numbers moved** on 2026-09-29 (This week removed): Anytime ⌘4, Someday ⌘5, Logbook ⌘6, All tasks ⌘7.
- **Completing is instant** (ADR 036): a completed task leaves at once; a mistake is recovered with Undo in the toast or `⌘Z`. A second click at the same spot within 0.5 s of a row leaving is ignored ([CMD-33]); if the owner ever reports "my click did nothing", that's the first suspect.
- **Counts:** the header counts the view's matches *including* a matching parent; a parent's chip counts the open tasks *below* it in any view, and its tooltip says how many this view shows ([UI-10]). The owner asked about 11 vs 12 and 13 vs 14 on day 4; both were consistent.
- **Tags are one word** (ADR 038): if the owner has older tags with spaces, Settings → Tags marks them ("contains a space") for renaming. Renaming or deleting a tag leaves views that mention it untouched (the panel lists them); if that becomes a trap, the ADR's "revisit if" applies. A view's drop rule that adds a multi-word tag fails only at drop time, with the error in a toast.
- **The Trash** holds every task deleted before the Trash existed too, as "Deleted earlier" (legacy rows have no `deleted_at`).

## Bug patterns to check for (review of 2026-09-28)

Most bugs found during the daily-use fixes fell into these patterns. Check new work against them; the guards named here exist.

- **A. A refresh wipes what the user is in the middle of** (drafts, confirmations). Guard: [UI-53] tests in `tests/e2e/refresh.spec.ts`, using `syncedChange()` from `tests/e2e/support.ts`. Reset local UI state only when the *identity* changes, and never overwrite a field that has focus. Matters more once sync (Phase 4) makes refreshes arrive at any time.
- **B. Single-task assumptions in commands that accept several.** Guard: [CMD-25], [CMD-26] tests. Commands with `when: hasSelection` loop over the selection and handle a mixed one; single-task commands require `selection.length === 1` in `when`.
- **C. Several layers handling one key.** Guard: [CMD-28] tests in `tests/e2e/keys-in-fields.spec.ts`. A component that handles a key stops it; a blur caused by removing a field must not save when Esc meant "cancel".
- **D. Races between fast input and async work.** Queue input behind pending commands (found 2026-09-28: the entry row's Enter read its place before a queued Tab; a pending [UI-55] single-click wiped a quick ⇧-click range — a new click must settle what's pending first); run timing-sensitive tests with `npx playwright test <file> --repeat-each=10` before committing.
- **E. List order assumed to be tree or creation order.** Use the rows as drawn (`listRows`) for anything the user sees as "above" or "below".
- **F. Spec says it, nothing checks the UI does it.** When a rule describes something visible, its test looks at the UI.
- **G. Test data not made the way the app makes it.** Guard: "test data" test in `tests/integration/fixture.test.ts`.
- **H. Code that orders or compares differently from the database** (`localeCompare` on order keys drew a first-inserted task last). Compare stored keys with plain `<`. Guard: drawn order equals `ORDER BY order_key`.
- **I. One broken item stopping everything** (a view needing repair froze the list). Anything computed for all views, properties or tasks skips an item that fails. Guard: [PROP-18] test in `tests/e2e/broken-view.spec.ts`.
- **J. Detecting a change by a value that can repeat** (two "Set do date" in a row looked like no change). Use a counter or identity. Testing lesson: **do things twice**; guard: `tests/e2e/linger-repeat.spec.ts`.
- **Testing lessons from day 4:** after switching views, wait for the *new list* (e.g. a row that only it has, or a checked checkbox in the Logbook), not just the heading: the heading changes a moment before the list reloads. The view editor opens asynchronously (it loads sample tasks first), so wait for its field to have focus before pressing Esc. A synthetic `dblclick` fires both clicks before the list refreshes; to test "the second click lands on the row that slid up", click, wait for the row to go, then click the same spot.
- **WebKit stalls under heavy CPU load** (clicks time out waiting for "stable"): E2E runs with 4 workers locally, and no local retries, so real races still show.

## What to do next

1. **While the daily-use period runs:** handle the owner's feedback. For each report:
   - reproduce it first, with the owner's exact steps, repeated (pattern J); if it doesn't reproduce, ask for the steps rather than guess;
   - change the spec first (or, for design changes, write the ADR *before* the code: `accepted (… in conversation)` if the conversation settled every point, otherwise `proposed`, shown to the owner, and built only once accepted; ask about anything unsettled; rule in `CLAUDE.md`). Search `docs/adr/` for any behaviour or number you change: if an ADR records it, a new ADR is needed, with `- Amends:` in its header and a back-link in the older ADR's status line and in the index;
   - add a test that reproduces it and fails on the old code, fix it, run `npm run verify`, commit with the spec IDs (plus `no-spec-change:` / `visual-change:` lines when they apply), and rebuild the app;
   - for visual choices, render the options and open them on the owner's screen (`open <png>`) before asking;
   - update this file.
2. **When the owner confirms the two weeks** (the drop-behavior check passed 2026-09-29; OQ-14 and OQ-17 were approved on 2026-09-28):
   - run `npm run phase:exit`;
   - set `docs/status.json` to `{"phase": 4}`, commit ("start Phase 4");
   - plan Phase 4 from `phases.md`:
     - switch CI back on (`.github/workflows/ci.yml` → `on: push` / `pull_request`; it's manual only since 2026-09-29). The E2E tests that assumed macOS (the Mac key labels in `context-menu.spec.ts`, `Meta+k` in `layout.spec.ts` [UI-31]) were fixed on 2026-09-29 but not yet seen passing on Linux; start with a manual run. [CMD-27] in `new-task-toast.spec.ts` was flaky once in WebKit; a CI run takes 11–16 minutes on one worker;
     - enable sync: the onboarding flow ([UI-23]), a devices screen, the relay URL;
     - deploy the relay on the owner's VPS behind the Cloudflare tunnel (bypassed hostname, WAF rate limit, a 10-minute idle keepalive check);
     - build `apps/agent`, a headless replica plus the MCP tools in `spec/agent-api.md` (MCP server `cinnabar`, system user `cinnabar-agent`, ADR 027), with an audit log and a systemd unit running as a dedicated user. `create_task` puts top-level tasks in the Inbox ([AGENT-10]);
     - times of day and the home timezone (ADR 035, accepted 2026-09-30 with its four decisions settled): spec first ([DATA-02], [DATA-10], [CMD-21], [FILT-09]), then storage, filters, pickers, chips, overdue timing, the agent's "today"; tests under several timezones;
     - add conflict and reparent-race integration tests, and a chaos test for the exit criterion. Re-run the [UI-53] refresh tests against real sync.

     Phase 4 needs the owner: VPS access, the Cloudflare setup, and the relay URL. Ask before assuming.
3. **Phase 5 (iPhone) note:** the right-click menu ([UI-50]) becomes a long-press menu with the same items; [UI-26] gives long-press to dragging, so reconcile them (iOS-style: hold opens the menu, moving the finger drags). Suppress Safari's long-press text selection on rows.

## Resuming a session

- **Two development machines** (since 2026-09-29), both working on `main` and pushing to GitHub, so **`git pull` before starting and push after every commit**:
  - **the Mac**, `~/experiments/cinnabar`: the only place the macOS app is built and the visual snapshots run;
  - **the VPS** (Contabo, Ubuntu 24.04, 4 CPUs, shared with the owner's Hermes agent), user `dev`, `~/cinnabar`, steered from the owner's iPad through Claude Code Remote Control. Node 24 comes from nvm, loaded in `~/.profile`, which also sets `E2E_WORKERS=2` and `E2E_SLOW_MACHINE=1` (read by `playwright.config.ts`; the second also by `vitest.config.ts`, which gives unit tests 30 s instead of 5 there). **Tests there** (the owner's choice, 2026-09-29; the rule is in `CLAUDE.md`), since a full `npm run verify` takes ~11 min:
    - while iterating: the affected E2E files, Chromium only (`npx playwright test tests/e2e/<file> --project=chromium`);
    - before each commit: `npm run verify:quick` (~62 s: typecheck 28 s, unit tests 14 s, lint 13 s, the rest ~7 s) plus the affected E2E files in both browsers (a 5-test file ~1 min, a 9-test file ~1.7 min, each including a ~25 s app build). About 2–3 minutes per commit;
    - after pushing: `npm run verify:commit`, run in the background, which runs the full `verify` on that exact commit in `~/cinnabar-verify` (cloned once, dependencies reinstalled only when `package-lock.json` changes; log in `~/cinnabar-verify/verify-<sha>.log`). It uses port 1420 and most of the CPU, so run no E2E tests in `~/cinnabar` until it finishes; code, unit tests and docs can go on. A failure is reported to the owner at once and fixed next, while the change is fresh;
    - a session ends only when a full verify has passed on its last commit;
    - visual snapshots skip themselves off macOS, so a change that affects layout gets its snapshot check at the next `verify` on the Mac; say so in the handoff. The Mac's own `verify` (3 min) also catches anything else the VPS let through. Its setup, and what is still pending, is recorded in the owner's Mycelium wiki: `references/procedures/vps-development-environment.md`. **Measured 2026-09-29** (full E2E suite; the M4 Mac takes 1.4 min with 4 workers): dev server with 2 workers 16.4 min and 58 tests timed out waiting for the page; with 1 worker 21.8 min, 14 timed out; a pre-built app with 2 workers 10.1 min, 13 timed out. Hence `E2E_SLOW_MACHINE`. The owner chose to try this on the current VPS before considering a dedicated-CPU one.
- **Read** `CLAUDE.md`, then this file, then `phases.md` and the spec files for the task at hand. Assistant memory also holds the owner's standing preferences and tooling gotchas; it is per machine (the VPS got a copy on 2026-09-29) and does not sync, so anything every session needs belongs in this file.
- **The owner's standing decisions** (also in `product.md` and the ADRs):
  - npm, Node LTS, TypeScript 7;
  - git remote `origin` = `git@github.com:sagarbehere/cinnabar.git` (private, SSH, since 2026-09-29); push after every commit. There is no pre-push hook (removed 2026-09-29), so run `npm run verify` before committing code;
  - no Xcode or Docker Desktop; iPhone as a PWA;
  - AGPL for the app, MIT for `packages/filter`;
  - leave `/Users/sagar/experiments/finzytrack` on the Mac alone (a different project on older TS/npm; the VPS has its own clone);
  - opinionated only where needed: user-changeable defaults over locked behaviour, and plain view filters over hidden per-view rules;
  - say task / subtask / parent / branch, never "project".
- **Build the macOS app:** `cd apps/app && PATH="$HOME/.cargo/bin:$PATH" npx tauri build --debug --bundles app` (builds `Cinnabar.app`; the name comes from `APP_DISPLAY_NAME`).
- **Dev URL hooks** (development build only):
  - `?seed=fixture&today=2026-09-27`: fixture data, fixed date;
  - `?seed=large`;
  - `?linger=1500`: shorter countdowns for tests.
- **Every ADR (000–037) is accepted.** ADR 035 (times of day) is scheduled for Phase 4. ADR 031's migration is replaced by 032. ADR 019 is partly superseded by 020 and amended by 021, 025, 036 and 037; 020 and 024 by 037; 021 and 025 by 036; 001 by 016; 027's last point is superseded by 029; ADR 023 supersedes OQ-02. **ADRs link both ways** (rule in `docs/adr/README.md`, since 2026-09-30): a new ADR names what it amends in its header, and the older one's status line links back, in the same commit. **Open questions:** OQ-18 (a small local AI model for typed input) is deferred until after Phase 4; all others are resolved.
