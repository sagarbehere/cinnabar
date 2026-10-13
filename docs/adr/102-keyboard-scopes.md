# 102. Keyboard scopes: one dispatcher, a stack of scopes, every key in the registry's notation (R-25)

- Status: **accepted (by owner, 2026-10-13, in conversation)**. The owner chose 3A (the keys of `stays` and `goes` commands on Help and Settings, `goes` keys on the view editor), 6A (the sheet lists every scope; its render is shown to the owner before it's built) and 7 (`Mod+Enter` only), then accepted decisions 1, 2, 4 and 5 as written; and, when unit 1 was built, P1 A and P2 A ("Found when building unit 1"). Being built.
- Date: 2026-10-13
- Amends: ADR 013 (the registry handles every global key; scoped keys use its notation), ADR 064 (`screen` decides which keys reach each screen, not only the Trash and Help), ADR 068 ("Clarified when built": `J`/`K` in Settings). Implements [CMD-28]'s precedence through scopes. Adds [CMD-51] (keys on each screen, decision 3, P1, P2); amends [UI-74] (`J K`, anywhere on a Settings tab), [UI-67] (keys and the footer's icons ask too), [UI-60] and [CMD-32] (the keys that work anywhere), and, with decision 6, [UI-60]'s groups.

## Context

R-25 found six ways keys are handled. The current code, checked 2026-10-13:
- **One window listener with a chain of guards** (`apps/app/src/App.vue` `onKey`): a drag, an open picker or question, a target inside a menu or dialog, the row editor, then the screen. Help, Settings and the view editor get only `Esc`, which App.vue handles itself (`closeScreen`). So `⌘,`, `⌘1`–`⌘9` (`screen: 'goes'`, which `registry.ts` documents as working "on every screen"), `⌘K`, `⌘Z` and `?` do nothing there.
- **Component handlers**, each with its own `stopPropagation` contract: the entry row (`TaskList.vue`, `EntryField.vue`), the row editor (`TaskRow.vue`), the quick filter, the view editor (`⌘⏎` read as `metaKey || ctrlKey`, not the platform's Mod), the date picker, the chip chooser, the combobox, the Settings lists (`SettingsList.vue`, R-27's interim), and `ConfirmDialog.vue`'s capture listener. Settings' name field and `PropertySettings`' fields handle Enter inline.
- **"Is a text field focused" three times:** `keyboard.ts`'s `isTextField` (with contentEditable), the store's `isTextFocused` (without), and `state.textFocused`.
- **Key text written out:** `ConfirmDialog` ("⏎", "Esc"), the entry row's hint ("⏎ done · ⇧⏎ add another"), the drag hint ("Esc cancels"), Help → Creating tasks' braces (`{Enter}`, `{⌫}`, `{Esc}`). On Windows and Linux these show Mac glyphs.
- **The shortcut sheet** ([UI-60]: "lists every key") builds from the registry plus a hand-written `ENTRY_ROWS`; it misses the view editor's `⌘⏎`, the row editor, the chip chooser's `⌥← ⌥→ ⌫`, the date picker's PageUp/PageDown/Home/End and the Settings lists' `↑ ↓`.

## Decision

1. **One dispatcher over a stack of scopes.** A scope is what has the keyboard: a dialog (`ConfirmDialog`), a picker, a field that owns keys (the row editor, the entry row, the quick filter, the view editor's form, the date picker's calendar, the chip chooser), and under them the screen (list, Trash, Settings, Help, view editor). The one window listener turns the event into the registry's notation (`keyString`) and offers it to the scopes from the top: the first scope whose keymap has the key handles it, and nothing below sees it. A modal scope (a dialog, a picker, the row editor) ends the search even for keys it doesn't handle. This replaces App.vue's guard chain and every component's `stopPropagation`. A component declares its scope with `useKeymap(scope, keymap)` (ui), pushed while it's mounted and focused; `[CMD-28]`'s order (question, picker, row editor, entry row, pane, Help's pane, selection) is the stack's order, so `closeInnermost` stays the screen scope's `Esc`.
2. **The screen scope's keys are the registry's.** On each screen, a key runs its command when the command's `screen` allows it there and its `when` holds; a text field with focus still takes every key but `Esc` ([CMD-28]). ADR 064's `screen` becomes the one rule for every screen (today App.vue cuts Help, Settings and the editor off before it).
3. **Which registry keys work on Help, Settings and the view editor** (owner's choice):
   - **A (recommended):** on Help and Settings, the keys of `stays` and `goes` commands (`⌘K`, `⌘Z`, `⇧⌘Z`, `⌘,`, `⌘1`–`⌘9`, `?`, `Esc`, and in a Settings list `↑ ↓ J K` with focus anywhere on its tab outside a field); on the view editor, only `goes` keys (`⌘,`, `⌘1`–`⌘9`), and those ask first when the draft has changes, as a sidebar click does ([UI-67]); `⌘Z` there stays the text fields' own undo. List keys (`N`, `X`, `E`, …) stay on the list.
   - B: `goes` keys only, on all three screens; `⌘K`, `⌘Z` and `?` keep working only on the list and the Trash.
   - C: as today (only `Esc`), plus `J`/`K` in the Settings lists.
4. **One `isTextField`** (input, textarea, select, contentEditable) in `packages/ui/src/logic`, used by the dispatcher and injected into the store for `ctx.editing` and the countdown's pause; the store's copy goes. Nothing in the app is contentEditable today, so nothing visible changes; a focused `<select>` keeps its arrow keys.
5. **Every key shown goes through `formatKeys`.** ConfirmDialog, the entry row's hint, the drag hint and Help's braces (`{keys:Enter}`) are written in the registry's notation, so Windows and Linux read "Enter", "Esc", "Backspace". A test fails on a key glyph written in a component or in core's help text.
6. **Scoped keys are declared next to the registry** (owner's choice for what the sheet shows): each scope's keymap, its keys and their titles, lives in `packages/core/src/commands/keymaps.ts` (no handlers; a component binds its handlers to those ids, and a key missing from the declaration doesn't type-check). The shortcut sheet is built from the registry and these declarations, so `ENTRY_ROWS` goes.
   - **A (recommended):** the sheet lists every scope, as [UI-60] already says ("lists every key"): new groups "Editing a task in its row", "In the view editor", "In a date picker", "Choosing chips", and the Settings lists' keys in "Moving around". A visible change: rendered for the owner before it's built.
   - B: the sheet keeps today's groups; the declarations serve only the bindings.
7. **The view editor saves on `Mod+Enter`** (`⌘⏎` on macOS, `Ctrl+Enter` elsewhere), as its hint already says; on macOS `Ctrl+Enter` stops saving (owner to confirm).

## Found when building unit 1 (2026-10-13)

Settled by the decisions above, written down for the build:
- **Esc** reaches every screen, the view editor included, as today: it is [CMD-28]'s innermost close (`detail.close`), and a text field takes every key but Esc. On the editor, the editor's own handler takes it first (Cancel, or "Keep editing" while it asks).
- **↑ ↓ J K on Help** do nothing, as 3A's list says: Help has no list. So the selection commands apply only where the screen shows a list (`CommandContext.list`), and a key no command takes on a screen is left to the page (arrows still scroll Help).

**Accepted (by owner, 2026-10-13, in conversation; visible, beyond the decisions above): A for both.**
- **P1. What ⌘K's palette acts on from Help and Settings.** Today the palette can't open there. Under 3A it can, and the target would carry the task list's selection, hidden behind the screen: "Complete task" would close Settings and complete tasks you can't see. **A (recommended):** as in the Trash ([CMD-32]), nothing is selected on Help and Settings, so commands that need selected tasks aren't offered; "New task", views, Settings and the rest are. B: the list's selection, as it was before the screen opened.
- **P2. Leaving the view editor with unsaved changes by a click on the sidebar footer's Help, Trash or Settings icon** drops the draft without asking today ([UI-67] covers only a view in the sidebar). Under 3A, `⌘,` asks first. **A (recommended):** those three clicks ask first too, with the same question, and go on after "Discard". B: only keys and sidebar views ask, as ADR 102 says.

## What makes each rule true (when built)

- Decisions 1–2 (unit 1, built): `packages/ui/src/logic/keymap.ts`: `createKeyScopes` (the stack, innermost first by `KEY_LAYERS`, [CMD-28]'s order; a `modal` scope keeps a key it lacks; a scope without `inFields` sees only `Esc` from a text field), `holdScope`/`useKeymap` (a scope held while mounted and `active`; beside the stack, as `useKeyHint` sits in `logic/key-hints.ts`, rather than in a `composables/` folder), `useMenuKeys` (a right-click menu holds the keys while open), and `keyString`, moved from `apps/app/src/keyboard.ts`; tests in `packages/ui/src/logic/keymap.test.ts`. App.vue's one listener dispatches; it holds the drag, question, picker and row-editor scopes from the store's state and the screen scope, and skips a press a focused control already used (`defaultPrevented`); the guard chain is gone. `ESCAPE` is core's (`registry.ts`), the notation's owner. Unit 2 adds a signature in `scripts/arch/signatures.ts` that flags `@keydown`, `addEventListener('keydown'` and `stopPropagation()` in a key handler outside `useKeymap`, at zero once the components have moved (not built in unit 1). E2E: `tests/e2e/keys-in-fields.spec.ts` ([CMD-28], unchanged, must pass).
- Decision 3 (unit 1, built): `apps/app/src/screen-keys.ts`: `screenTakes(screen, keys)` (the list every command, the Trash, Help and Settings `stays` and `goes`, the editor `goes`, `Esc` everywhere), `judgedAtTurn` (on the list and the Trash a key is claimed at its press if bound and resolved at its turn, since queued keys change its target; elsewhere a key no command runs now is left to the page), `takesKeyOn`; tests in `apps/app/src/screen-keys.test.ts`. The registry's `commandForKeys`/`isBound` take the screen's filter; `runKey` passes it. The selection keys need `CommandContext.list` (`hasList`, core `commands/kit.ts`; `commands.test.ts`). P1: `pinTarget` pins no selection while a screen replaces the list (`target.test.ts`). Whether a run closes the screen first is one rule, `listFirst(screen, command, by)` (`screen-keys.ts`): not for a command that stays; Settings goes for a key or the palette but not for its own panels' commands; never the editor. `runNow` (with `by` from `runKey` and the palette's `palettePick`), `selectView` and a sidebar view (`openFromSidebar`) ask it. P2 and the editor's `goes` keys: the store's `leaveEditor`, through which every way out of the editor goes: the UI actions that open a screen or a view, a sidebar view, and a palette pick (from Quick find) of anything but a command that stays (`editor.leaving` holds where to go after "Discard"). E2E: `tests/e2e/screen-keys.spec.ts`; `leave-screen.spec.ts`, `keys-in-fields.spec.ts` and `list-cursor.spec.ts` unchanged and passing. `SettingsList.vue`'s own `@keydown` is gone: ↑ ↓ J K reach the Settings lists as the registry's.
- Decision 4: one `isTextField`, its unit test; the store takes it injected (`createAppStore` options).
- Decision 5: a unit test in `packages/ui` that scans components and `packages/core/src/creating-help.ts` for key glyphs outside `formatKeys`.
- Decision 6: `shortcutSheet` builds from `keymaps.ts`; its unit test (`shortcut-sheet.test.ts`) checks every declared key appears once.

## Order of work

One unit each, reviewed and pushed: (1) the scope stack and the dispatcher, App.vue's guard chain gone, decision 3; (2) the components onto `useKeymap`, one or two per commit (entry row and row editor, quick filter, view editor, date picker and chip chooser, combobox and ConfirmDialog, SettingsList); (3) `isTextField` and the key text; (4) the sheet from the declarations (decision 6, after its render).

## Sync impact

None: keys and screen state, nothing written.

## Consequences

- One place decides which key goes where; a new screen or field states its keys instead of adding a guard.
- Under 3A, `⌘K`, `⌘Z`, `⌘,`, `⌘1`–`⌘9` and `?` start working on Help and Settings.

## Revisit if

A scope needs to pass some keys through and stop others (then the keymap marks them), or the phone (Phase 5) needs keyboard scopes for an external keyboard.
