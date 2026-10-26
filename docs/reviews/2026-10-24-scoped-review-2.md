# Scoped review, 2026-10-24, the second (ADR 170)

Reviewed up to: `c1cc701`

This review covers d4ac2d6..c1cc701, 14 commits. They are ADR 184's second unit, the text size panel (`TextSizePanel`, `settings.textSize`, `TEXT_SIZE_KEYS`, `textSizePanel` in `OVERLAYS`, `dialogHoldsFocus`), with its review fixes; the fixes for R-259–R-265 (the field roles `--text-field*`, the floored `--row-h-phone`, `startDeviceValue` and `DeviceValue<T>`, TaskList's row probe, the `shown` watch, `BarBack`/`BarMore`/`.bar-button`, two texts), with their review fixes; Help's headings test from `SHEET_GROUPS`; and ADR 172 decision 5, the dialogs as sheets (D71: `.modal-dialog` as every modal's place, `--dialog-top`/`--dialog-w`/`--dialog-pad`, the safe-area tokens and `#app`'s padding, `keyboard.ts` and `--keyboard-inset`, the phone's press-size tokens, `smallTargets`' `within` and `scroll`), with its review fixes. Ids continue from [2026-10-24-scoped-review.md](2026-10-24-scoped-review.md). Its R-259–R-265 are fixed, as checked here: R-259 in `tokens.css:62`; R-260 by the three field roles, each field naming one, and `design.test.ts`' rule; R-261 by the probe (`TaskList.vue:108-118`), its `textSize` prop gone; R-262 by the `shown` watch (`App.vue:155-159`), with one leftover, R-266; R-263 by `device-value.ts`, `memoryTheme` and `memoryTextSize` gone; R-264 by `BarBack`, `BarMore` and `.bar-button`; R-265 in ADR 184 and `storage.ts:50`. B-70 and B-71 are new in the range and aren't reported again. No test was run (the full run of `c1cc701` passed).

## Findings

#### R-266 Whether the list takes the focus back is decided in four places, with three different tests of "something else holds it"
- **Severity:** debt (a half-fixed R-262: it asked for one trigger reading one fact; the range added a second watch and a third gate beside the older one).
- **Evidence:**
  - `apps/app/src/App.vue:145-151`: a watch on `picker`, `editingId`, `viewId` and `entry` calls `focusList()` when `!picker && !editing && !entry && !isTextField(document.activeElement)`. The overlays are named by hand.
  - `App.vue:155-159` (R-262, and F2 of 2c181e8): a watch on `shown` calls it unless `typingOverlay(s.state)` or `s.state.quick`. `typingOverlay` (`state/overlays.ts:66`) already covers the picker, the row editor and the entry row that the first watch lists by hand, and every question.
  - `App.vue:58-64` (9bd4345, F2 of it): `focusList` itself returns early on `dialogHoldsFocus(s.state)` (`overlays.ts:60`), a third test over the same catalogue, `holds` this time, not `takesTyped` or `field`.
  - What hands the focus back after a dialog closes differs by dialog. The subtask question chains `.then(focusList)` (`App.vue:432-433`) and the row editor calls it on `end-rename` (`:359`). The text size panel, opened from the palette over the list ([CMD-54]), closes through `closeTextSize` (`:445`) with no call. The panel holds the focus while open, and the palette's own focus is gone by then, so nothing gives the list the keys again. **Suspicion, not confirmed in the browser:** after *Text size…* → Enter from the palette, the list doesn't have the focus. No test checks it (`settings.spec.ts`' palette test checks only the title's size).
- **Canonical:** one predicate in `state/overlays.ts`, read from the catalogue: `holdsFocus(s)`, true while an overlay that takes typing is open (`takesTyped`, which includes every `holds` dialog and every `field`) or the quick filter is. Add `quick` to `OverlayState` so the predicate can see it. Then one watch in App.vue on `[shown, holdsFocus(state)]` focuses the list or the Trash whenever it is shown and nothing holds the focus. That covers a dialog closing, a picker or edit ending, and a screen giving way, so the `.then(focusList)` calls, `closeScreen`'s call, the hand-listed watch and `dialogHoldsFocus` go. `isTextField(document.activeElement)` stays as the DOM's part (a field in a pane, which no overlay names).
- **Steps:** add the predicate and its test over every `OVERLAYS` entry (as `dialogHoldsFocus`' test does); merge the two watches; remove the per-caller calls; add an end-to-end check that the list has the focus after the panel closes from the palette.
- **Spec/ADR:** none.
- **Guard:** the predicate's catalogue test, so a new overlay needs no edit in App.vue. A grep signature on `focusList()` outside the one watch and the start would hold the per-caller form.
- **Status:** fixed (0c49938, and review F1 of it: the quick filter's own hand-back). The guard is `holdsFocus`' catalogue test; no grep signature on `focusList()`: a new check needs a measured failure and the owner's yes (rule 11), and a direct `.focus()` call is the reviewer's to catch, as it caught the quick filter's. Unlike the canonical text, the quick filter holds nothing (review F1 of 55f5359, 331e1c3): it stays open while the list has the keys, and its field keeps the focus as any field does; the watch follows it opening and closing. `holdsFocus` stays a name of its own though it is `typingOverlayOpen` today: it is what the focus asks, and the one place to change if something else comes to hold the keys.

#### R-267 `.form-control`'s height became a token the phone raises (`--field-h`), but five other fields write their own height and stay under 44px on the phone
- **Severity:** debt (an owner the range made, applied to one of the six places that draw the same field).
- **Evidence:**
  - `packages/ui/src/styles/app.css:309-318`: `.form-control` is `height: var(--field-h)`, with a border, a radius, `padding: 0 10px` and a field role. The phone's block sets `--field-h: var(--hit-min)` (`tokens.css:164`).
  - These fields copy that look with a literal height, which the phone doesn't raise:
    - `FlagSelect.vue:34` `.flag`, 28px. This one is on a task's screen, which is built ([UI-84]).
    - `TagSettings.vue:174` `.field`, 36px.
    - `SettingsScreen.vue:340-342` `.row select, .name`, 34px.
    - `PropertySettings.vue:300-302` `.field input, .field select`, 40px.
  - Each also names `--text-field*` since fecbbfb/da7ba79, so R-260's sweep found them as fields but left their heights alone. [UI-32] says "every control a finger presses is at least 44 by 44" on the phone.
  - A related split in the same range: `TextSizePanel.vue:104` gives the slider `min-height: var(--hit-min)` in both arrangements (its comment says "on the phone"). The range's other press sizes are tokens raised only in the phone's block.
  - B-70 holds running `smallTargets` on each screen. It doesn't hold the owner split: the press check will report these fields, and each will then be patched in its own file.
- **Canonical:** a field is `.form-control` (ADR 132's shared class, the owner of "a select or a text box in a form"). Each of the five takes the class and sets only its width or place, as `.form-control`'s comment says. A field whose desktop height really differs (the flag's 28px in a pane row) gets a named token beside `--field-h` that the phone's block raises too. The slider's press area becomes a phone token (`--slider-h`, or `--field-h`).
- **Steps:** move the five to `.form-control` (their snapshots change only where the height differs today); give the slider a token; `smallTargets` at 13px on a task's screen and Settings then passes for these.
- **Spec/ADR:** none.
- **Guard:** a stylelint or signature rule that a `height` declaration in a rule matching `input`, `select` or `textarea` names a token (ADR 172 decision 4's length rule already counts the literals in `scripts/arch/baseline.json`, but the baseline lets them stay). Or B-70's runs on a task's screen and Settings, which would catch the class as drawn.
- **Status:** fixed: each field takes `.form-control` and keeps its desktop height by its own `--field-h`; `--press-min` raises them, a list's items and the slider on the phone (D72). With review F1 of 0c2b3e1: a property's value field on a task's screen (borderless, not a `.form-control`) has the same floor, and the phone test measures every field there at 13px; Settings' phone screens are B-70's. With review F1–F2 of aea1674: the phone's field test measures every field's height where it measures its text (a task's screen, the entry row, the quick filter, the palette, the view editor, every Settings section, Join), which found four more (a task's title, a property option's label, the entry row's input, the quick filter's bar), all floored by `--press-min` or a phone token.

#### R-268 A dialog's title, its row of buttons and its left-hand button are written four times; 5ae7ee2 moved the dialogs' place to `.modal-dialog` but stopped there, and the panel added the fourth copy
- **Severity:** debt.
- **Evidence:**
  - The title, the same 3 lines each (`font-size: var(--text-body); font-weight: 600`, a margin): `AddDeviceDialog.vue:97` `.ad-title`, `SyncDialog.vue:205` `.sd-title`, and `TextSizePanel.vue:81` `.ts-title`, new in 9bd4345.
  - The buttons' row: `AddDeviceDialog.vue:127` `.ad-actions`, `SyncDialog.vue:311` `.sd-actions`, `ConfirmDialog.vue:116` `.cf-actions` and `TextSizePanel.vue:123` `.ts-actions`. Two wrap and two don't (`flex-wrap` in `.sd-` and `.cf-` only). At 24px on a 390px sheet that decides whether *Default* and *Done* stay on one line.
  - The left-hand button (`margin-right: auto`): `.ad-left` (`:134`), `.cf-left` (`:123`), `.sd-left` (`:319`), `.ts-left` (`:130`).
  - `.modal-dialog`'s defaults are written as `var()` fallbacks in `app.css` (`--dialog-top, 18vh` at `:191`; `--dialog-pad, 20px` five times at `:195`, `:215-216`), not declared once as `--dialog-w` is (`tokens.css`).
- **Canonical:** the shared modal classes in `app.css` beside `.modal-dialog` (ADR 132's way): `.modal-title`, `.modal-actions` (wrapping), `.modal-actions-left`. Each dialog keeps only what is its own. `--dialog-pad` and `--dialog-top` defaults are declared once in `tokens.css` beside `--dialog-w`, and the sheet's rule reads them without fallbacks.
- **Steps:** add the three classes; move the four dialogs to them; declare the two defaults; the dialogs' snapshots should not change, except where wrapping now applies.
- **Spec/ADR:** none.
- **Guard:** jscpd doesn't see four-line CSS rules. The reviewer, or a stylelint rule that a component's rule doesn't repeat a shared class's declarations. A new rule needs the owner's yes (rule 11), so the reviewer.
- **Status:** fixed: `.modal-title`, `.modal-actions` (wrapping), `.modal-actions-left` in app.css; `--dialog-top` and `--dialog-pad` declared in tokens.css; `outline: none` on `.modal-dialog`.

#### R-269 What a device value shows after `set` is `next` as given, while every other reader sees it through its `LocalValue`'s reader: `settings.textSize { size: 30 }` draws 30px here and 24px everywhere else
- **Severity:** minor (no control sends a size outside the range today; the slider has `min` and `max`. But the command is public, and the agent is a caller to come).
- **Evidence:**
  - `packages/ui/src/logic/device-value.ts:37-40`: `set(next)` writes `next`, then `show(next ?? fallback)`. But `read()` (`:25`), which `follow` and the next start use, goes through `kept.read`. For the text size that is `inRange`, rounded and clamped (`packages/core/src/commands/text-size.ts:8,14`).
  - `packages/core/src/commands/settings.ts:48`: `settings.textSize` passes `args.size` on unchecked. So `run('settings.textSize', { size: 30 })` (or 13.5) sets `--title-size: 30` in this window. Another window's `follow`, and this one after a reload, show 24 (or 14). The value a window shows and the value it kept disagree, and §2 puts "decides a value" in core. ADR 184 decision 1 says a size outside the range "reads as the nearest end".
- **Canonical:** the command decides the value. `settings.textSize` gives `setTextSize` the size in range (export `inRange` as `textSizeIn`, which `textSizeAfter` already uses). Separately, `startDeviceValue.set` shows what its own reader makes of what it kept (`show(next === null ? fallback : (kept.read(next) ?? fallback))`), so the window and every other reader agree for any device value.
- **Steps:** both edits; a core test of `settings.textSize` with 30 and 13.5; a `design.test.ts` case where `set` is given a value the reader changes.
- **Spec/ADR:** none.
- **Guard:** the two tests.
- **Status:** fixed: `settings.textSize` keeps a size in the range (`textSizeIn`, exported from core's `text-size.ts`), and `startDeviceValue.set` shows what its own reader makes of what it kept, so the window and every other reader agree for any device value.

#### R-270 *Default* is enabled by comparing the size with 17, not by whether a size is kept, so a device that chose 17 can't forget its choice
- **Severity:** minor (an identity-by-value case, §3 "Tell whether something changed"; it shows only if the default changes, ADR 184's "Revisit if").
- **Evidence:** `packages/ui/src/components/TextSizePanel.vue:66`: `:disabled="size === TEXT_SIZES.default"`. ADR 184 decision 4 and [UI-94] say *Default* "forgets the choice". Moving the slider to 17 keeps 17 (`setSize(17)`), and *Default* is then disabled, so the kept 17 stays. If a later version changes the default, this device keeps 17 while the user believes it follows the default. `DeviceValue<T>` (`device-value.ts:14-21`) has no way to say whether anything is kept.
- **Canonical:** `DeviceValue<T>` exposes `chosen: boolean` (whether a value is kept, reactive), set by `startDeviceValue`. The panel disables *Default* on `!chosen`, or *Default* is always enabled. **Open question for the owner:** if the slider set to 17 should count as "the default" (forgetting the choice), then `settings.textSize` writes `null` for 17, and [UI-94] says so.
- **Steps:** add `chosen`; pass it to the panel; a test that 17 chosen, then *Default*, leaves nothing kept.
- **Spec/ADR:** none for `chosen`; a [UI-94] sentence for the other answer.
- **Guard:** the unit test over `startDeviceValue`.
- **Status:** fixed (D73): `DeviceValue<T>` has `chosen` (reactive: whether a value is kept and reads), and the panel's *Default* is disabled on `!chosen`; a chosen 17 stays a choice, which *Default* forgets. [UI-94] says *Default* can be pressed whenever a size is chosen, 17px included.

#### R-271 The size's words ("17 px") are written three times in two components, and *aA*'s label repeats its command's title
- **Severity:** minor.
- **Evidence:**
  - `SettingsScreen.vue:166` `{{ textSize }} px`; `TextSizePanel.vue:56` `` :aria-valuetext="`${size} px`" `` and `:62` `{{ size }} px`. [UI-94] words it ("shown in pixels ("17 px")"). §3 says text that several components show goes in ui `logic/` (as `paneText`).
  - `SettingsScreen.vue:168`: `<CommandButton command="settings.textSize" label="Text size…" …>`, and the command's title is `'Text size…'` (`packages/core/src/commands/settings.ts:45`). `CommandButton`'s `label` is "when it isn't the command's title (Q77: a label that is the title isn't written again)". One instance outside the range is the same: `PropertySettings.vue:112`, `label="New property"` on `property.create`, whose title is `'New property'` (`commands/properties.ts:15`).
- **Canonical:** one `textSizeText(size)` in `packages/ui/src/logic/text-size.ts`, used by all three. Drop both `label`s that equal their command's title. For an `icon` button the accessible name then comes from `titleOf`, as `name` already falls back to it.
- **Steps:** the formatter; the three uses; remove the two `label`s.
- **Spec/ADR:** none.
- **Guard:** a component test, or a signature, that a literal `label` on a `CommandButton` never equals its command's registry title (built from the registry, as the catalogue rule asks). Today nothing checks Q77.
- **Status:** fixed: `textSizeText` in ui's `logic/text-size.ts`, used by Settings and the panel; the labels equal to their command's title are dropped (*aA*, *New property*, and a third the guard found: the sidebar's Trash). The guard is `packages/ui/src/logic/command-labels.test.ts`, which reads every component's `CommandButton` tags and compares a written-out `label` with the registry's title.

#### R-272 Stale texts: the panel's header still says the sheet "comes with [UI-88]", and the panel's keys leave out ↑ and ↓, which [UI-94], ADR 184 and the panel's own comment give it
- **Severity:** minor.
- **Evidence:**
  - `packages/ui/src/components/TextSizePanel.vue:3-4`: "A dialog here; a sheet on the phone comes with [UI-88]". 5ae7ee2 built it (`.modal-dialog`, D71), and `phone-sheets.spec.ts` checks the panel as a sheet.
  - `packages/core/src/commands/keymaps.ts:151-152`: `TEXT_SIZE_KEYS.size` is `['ArrowLeft', 'ArrowRight', 'Home', 'End']`. ADR 184 decision 2 says "← → (and ↑ ↓, Home, End)", [UI-94] says "the arrow keys, Home and End", and the panel's comment (`TextSizePanel.vue:4`) says "← → ↑ ↓". The shortcut sheet (`SHEET_GROUPS`' "In the text size panel"), built from the keymap, so shows two arrows fewer than the slider takes.
- **Canonical:** the comment says what is built; the keymap declares the four arrows (it is `handledBy: 'library'`, so it only describes them), with its title worded to match.
- **Steps:** two text edits; `docs:gen` for the generated keyboard page.
- **Spec/ADR:** none.
- **Guard:** the reviewer.
- **Status:** fixed: the panel's header says what is built; `TEXT_SIZE_KEYS.size` declares the four arrows (`docs:gen`).

#### R-273 Only the sheets stand on the on-screen keyboard: a toast, placed from the bottom by its own rule, sits behind it, and B-71 names only the completion list for this class
- **Severity:** minor (reachable now: Enter in the phone's entry row creates a task with the keyboard up, and [CMD-30]'s toast and its *Undo* are drawn under the keyboard).
- **Evidence:**
  - `packages/ui/src/components/Toast.vue:38`: `bottom: calc(32px + var(--safe-bottom))`. `--keyboard-inset` (`tokens.css`, kept by `apps/app/src/keyboard.ts`) is read only by the phone's `.modal-dialog` (`app.css:209-216`).
  - 5ae7ee2's sweep for placements that ignore the keyboard searched `innerHeight` (finding B-71, `EntryField.vue`'s completion list), not the fixed `bottom:` placements. The toast is the other one in the app (`App.vue:479`'s banners are at the top; `DragOverlay` has no phone use).
  - [UI-88] promises the sheets stay above the keyboard and the toasts clear of the home indicator. It doesn't say where a toast goes while the keyboard is up. **Open question for the owner**, if a toast should stay under the keyboard.
- **Canonical:** one rule for "the bottom a fixed element stands on": a token, for example `--screen-bottom: max(var(--safe-bottom), var(--keyboard-inset))`, that the toast (`bottom: calc(32px + var(--screen-bottom))`), the sheet and, with B-71, the completion list's placement read. The sheet's padding already writes `max(0px, var(--safe-bottom) - var(--keyboard-inset))`, the same relation.
- **Steps:** the token; the toast and the sheet on it; extend B-71's entry to name the toast, or fix both together; `phone-sheets.spec.ts`' toast check with `--keyboard-inset` set.
- **Spec/ADR:** a [UI-88] clause ("above the on-screen keyboard while it is up", for toasts) if the owner agrees.
- **Guard:** the e2e check with the keyboard's inset set.
- **Status:** fixed: `--screen-bottom` (the bottom inset or the keyboard), which the toast and the sheet's padding read; [UI-88] says a toast stands above the keyboard (D72).
