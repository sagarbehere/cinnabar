# 108. The `P` key sets one property, chosen by id (R-31, Q18)

- Status: **decisions 1–4 accepted (by owner, 2026-10-01, `docs/reviews/2026-10-01-decisions.md` Q18, option 3)**; decision 3 and decision 1's read-time default built (2026-10-14). **The details under "Details" accepted (by owner, 2026-10-14, in conversation)**; decisions 1, 2 and 4 built (2026-10-14).
- Date: 2026-10-14

## Context

R-31: `P` was wired to the property keyed `priority` by that literal in three places (the command, the pane's field, the picker); [CMD-07]'s table said "or any property marked with a hotkey in its def", and no such mark exists. Q18 (the decisions file) found a bug the review missed and the owner chose option 3. Reproduced 2026-10-14, after ADR 102's keyboard rework, in both browsers: on a new install (no property keyed `priority`) or after that key is renamed or deleted, `P` with a task selected set the picker's state, the picker had nothing to draw, and its modal key scope (held whenever `state.picker` was set, `apps/app/src/App.vue`) swallowed every key: ⌘K opened nothing until a click. The same scope also jams when the property of an open value picker is deleted on another device (`pickerProps` returns nothing for it): one class, two ways in.

## Decision

1. **(accepted, Q18 1)** `P` sets the property a synced setting names by id ([DATA-27]'s pattern); never set, it is the live property keyed `priority`, worked out when read (nothing written at start-up, R-45); "unbound" is stored as an explicit empty value.
2. **(accepted, Q18 2)** Settings → Properties: the selected property's panel has a "Set with P" switch; on moves `P` to it, off on the bound one leaves `P` unbound; a command, undoable, with a keyboard path.
3. **(accepted, Q18 3)** When `P` has no live property, `task.setPriority` isn't offered: `P` does nothing, the shortcut sheet and the hints leave it out, and nothing jams.
4. **(accepted, Q18 4)** Core exposes which property `P` sets; the `'priority'` literals go. When bound, the command's title and the [UI-61] hints use the property's name. (Q18 5 is void: N4 removed the pill.)

## Details (accepted by owner, 2026-10-14, in conversation)

- **The setting:** key `p_property` in `setting` (one row, id from its key, `settingId`), value a property id, or `""` for unbound; read by `propertyForP(properties, setting)`.
- **The switch's command:** `property.setP` ("Set with P", args `{ id, on }`), undo label "Set with P: Priority" / "P unbound"; the switch is a `Switch.vue` in the property's panel under its type, beside "Inherited by subtasks". *Built with args `{ key, on }`, like every other `property.*` command, which names its property by key and finds its id (`propertyByKey`); what is stored is the id, as decided.*
- **[PROP-23]** (the number the decisions file reserved): "A property's panel has a "Set with P" switch. On, `P` sets that property ([CMD-07]); turning it on for another moves `P` there; off leaves `P` unbound. Never set, `P` sets the property keyed `priority`, if there is one."
- **The title:** `task.setPriority` keeps its id; its title becomes the property's name ("Priority", "Energy"), and with none it isn't listed.

## Built (2026-10-14), and what makes each part true

- **The shortcut sheet and every other place a command is offered:** a command's `needs` (new, `packages/core/src/commands/registry.ts`) says the data it acts on exists; `available`, `run` and `shortcutSheet` (which now takes the loaded properties) ask it, so `P` without its property is offered nowhere (`shortcut-sheet.test.ts`).
- **Decision 3:** `propertyForP` (`packages/core/src/property-for-p.ts`, `property-for-p.test.ts`) was at first the read-time default only (the live property keyed `priority`; decisions 1, 2 and 4 below made it read the setting too); the command's `needs` asks it of the screen's loaded properties (`CommandContext.loaded`, required: the store's `context`), so with none the registry neither lists nor runs it (`packages/core/src/commands/commands.test.ts`). The pane's field shows `P` only for the property the store marks `setWithP` from the same function.
- **The jam's class (keys held by something not drawn):** `holdWhileShown` (`packages/ui/src/logic/keymap.ts`, `keymap.test.ts`) holds a modal scope on the condition that draws it and closes one open but not drawn; App.vue holds the picker's key scope with it only while `pickerProps()` draws something, and closes a picker that has nothing to draw; it holds the row editor's only while the edited row is drawn, and ends an edit whose row left (WebKit sends no `focusout` for a removed input, so in the Mac app a row deleted on another device while edited left every key held). `tests/e2e/keys-unseen.spec.ts`: `P` on a new install, then ⌘K opens the palette; a value picker whose property is deleted on another device closes; a row edited while another device deletes its task ends its edit (fails in WebKit on the old scope). What the screen should keep in those cases ([UI-53]) is OQ-21, for the owner; the fix changes only the held keys.
- **The literal:** signature `literal-property-key` allows `'priority'` only in `property-for-p.ts` (it was in `defaults.ts` and `PropertyEditor.vue`).
- **Decision 1, the setting:** `P_PROPERTY_SETTING` (`p_property`), `UNBOUND` and `readPBinding` in `packages/core/src/settings.ts` (the owner of synced settings); `loadSchema` reads it into `Schema.pBinding`, and `propertyForP({ properties, pBinding })` gives the bound property by id, none when unbound or when the bound property is deleted (no fallback: it was set), and, never set, the one keyed `priority` (`property-for-p.test.ts`; a rename keeps it, a deletion unbinds it, `settings.test.ts`). `settingProblem` holds the stored value to an id or the empty text, so an import checks it ([EXP-09]). Two devices moving `P` at once end with one, the later write winning (`tests/sync/settings.test.ts`).
- **Decision 2, the switch:** the operation `setPProperty(tx, ctx, schema, { id, on })` (`packages/core/src/operations/settings.ts`): on writes the id (refused for a property whose key breaks [DATA-26], which is in no task's columns); off writes `UNBOUND` only when `P` sets that property, else nothing. The command `property.setP` (`packages/core/src/commands/settings.ts`, beside the other synced settings, args `{ key, on }`), one undo step labelled "Set with P: Energy" or "P unbound" (`commands.test.ts`). `PropertySettings.vue` draws a `Switch` labelled "Set with P" under "Inherited by subtasks" (not for a flagged property, which can't take `P`), checked from the store's `setWithP` (`propertyForP`); its keyboard path is Tab and Space. `tests/e2e/settings.spec.ts` turns it on and off by keyboard and presses `P` (fails with the switch's wiring removed).
- **Decision 4, the title:** a command's `title` may be worked out from the loaded properties (`(loaded) => string`); every reader goes through `commandTitle(c, loaded)` or `registry.titleOf(id, loaded)` (the palette, menus, the notice's buttons, the shortcut sheet, errors, the generated keymap doc), and the type makes a reader that uses `title` as text fail to type-check. `task.setPriority`'s is its property's name; without data (`NOTHING_LOADED`, the generated doc) it reads "Set the property P sets" (`commands.test.ts`, `shortcut-sheet.test.ts`; the palette in `settings.spec.ts`).

## Where this lives

`packages/core/src/property-for-p.ts` (new row in `docs/architecture.md` §1, "Which property `P` sets"); the command in `packages/core/src/commands/defaults.ts`; the app's picker scope in `apps/app/src/App.vue`. [CMD-07]'s table row for `P` is rewritten. Searched the tests for `task.setPriority` and `'priority'`: `commands.test.ts`'s [UI-61] case runs it with the fixture's properties (kept); the fixture's `priority` property stays.

## Sync impact

Decision 1's setting is one synced row (id from its key), the later write winning; one letter names one property by construction, so two devices can't bind it twice. A property deleted on one device while another binds `P` to it leaves `P` unbound on both, and the switch binds it again. Nothing is written at start-up: never set, the default is worked out when read.

## Consequences

`P` can't jam the keys; a property renamed from `priority` before the setting was ever written loses `P` until the switch is turned on for it (once set, `P` follows the property by id through renames).

## Revisit if

A second letter is wanted (one setting per letter).
