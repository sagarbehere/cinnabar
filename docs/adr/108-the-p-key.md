# 108. The `P` key sets one property, chosen by id (R-31, Q18)

- Status: **decisions 1–4 accepted (by owner, 2026-10-01, `docs/reviews/2026-10-01-decisions.md` Q18, option 3)**; decision 3 and decision 1's read-time default built (2026-10-14). **The details under "Proposed" are new to the owner** (2026-10-14): not built until accepted.
- Date: 2026-10-14

## Context

R-31: `P` was wired to the property keyed `priority` by that literal in three places (the command, the pane's field, the picker); [CMD-07]'s table said "or any property marked with a hotkey in its def", and no such mark exists. Q18 (the decisions file) found a bug the review missed and the owner chose option 3. Reproduced 2026-10-14, after ADR 102's keyboard rework, in both browsers: on a new install (no property keyed `priority`) or after that key is renamed or deleted, `P` with a task selected set the picker's state, the picker had nothing to draw, and its modal key scope (held whenever `state.picker` was set, `apps/app/src/App.vue`) swallowed every key: ⌘K opened nothing until a click. The same scope also jams when the property of an open value picker is deleted on another device (`pickerProps` returns nothing for it): one class, two ways in.

## Decision

1. **(accepted, Q18 1)** `P` sets the property a synced setting names by id ([DATA-27]'s pattern); never set, it is the live property keyed `priority`, worked out when read (nothing written at start-up, R-45); "unbound" is stored as an explicit empty value.
2. **(accepted, Q18 2)** Settings → Properties: the selected property's panel has a "Set with P" switch; on moves `P` to it, off on the bound one leaves `P` unbound; a command, undoable, with a keyboard path.
3. **(accepted, Q18 3)** When `P` has no live property, `task.setPriority` isn't offered: `P` does nothing, the shortcut sheet and the hints leave it out, and nothing jams.
4. **(accepted, Q18 4)** Core exposes which property `P` sets; the `'priority'` literals go. When bound, the command's title and the [UI-61] hints use the property's name. (Q18 5 is void: N4 removed the pill.)

## Proposed (new to the owner, 2026-10-14)

- **The setting:** key `p_property` in `setting` (one row, id from its key, `settingId`), value a property id, or `""` for unbound; read by `propertyForP(properties, setting)`.
- **The switch's command:** `property.setP` ("Set with P", args `{ id, on }`), undo label "Set with P: Priority" / "P unbound"; the switch is a `Switch.vue` in the property's panel under its type, beside "Inherited by subtasks".
- **[PROP-23]** (the number the decisions file reserved): "A property's panel has a "Set with P" switch. On, `P` sets that property ([CMD-07]); turning it on for another moves `P` there; off leaves `P` unbound. Never set, `P` sets the property keyed `priority`, if there is one."
- **The title:** `task.setPriority` keeps its id; its title becomes the property's name ("Priority", "Energy"), and with none it isn't listed.

## Built (2026-10-14), and what makes each part true

- **The shortcut sheet and every other place a command is offered:** a command's `needs` (new, `packages/core/src/commands/registry.ts`) says the data it acts on exists; `available`, `run` and `shortcutSheet` (which now takes the loaded properties) ask it, so `P` without its property is offered nowhere (`shortcut-sheet.test.ts`).
- **Decision 3:** `propertyForP(properties)` (`packages/core/src/property-for-p.ts`, `property-for-p.test.ts`) is today the read-time default only (the live property keyed `priority`); the command's `needs` asks it of `CommandContext.properties` (new, required, the screen's loaded properties: the store's `context`), so with none the registry neither lists nor runs it (`packages/core/src/commands/commands.test.ts`). The pane's field shows `P` only for the property the store marks `setWithP` from the same function.
- **The jam's class (keys held by something not drawn):** `holdWhileShown` (`packages/ui/src/logic/keymap.ts`, `keymap.test.ts`) holds a modal scope on the condition that draws it and closes one open but not drawn; App.vue holds the picker's key scope with it only while `pickerProps()` draws something, and closes a picker that has nothing to draw; it holds the row editor's only while the edited row is drawn, and ends an edit whose row left (WebKit sends no `focusout` for a removed input, so in the Mac app a row deleted on another device while edited left every key held). `tests/e2e/keys-unseen.spec.ts`: `P` on a new install, then ⌘K opens the palette; a value picker whose property is deleted on another device closes; a row edited while another device deletes its task ends its edit (fails in WebKit on the old scope). What the screen should keep in those cases ([UI-53]) is OQ-21, for the owner; the fix changes only the held keys.
- **The literal:** signature `literal-property-key` allows `'priority'` only in `property-for-p.ts` (it was in `defaults.ts` and `PropertyEditor.vue`).
- Not built: decisions 1 (the setting), 2 (the switch) and 4's titles, waiting for "Proposed".

## Where this lives

`packages/core/src/property-for-p.ts` (new row in `docs/architecture.md` §1, "Which property `P` sets"); the command in `packages/core/src/commands/defaults.ts`; the app's picker scope in `apps/app/src/App.vue`. [CMD-07]'s table row for `P` is rewritten. Searched the tests for `task.setPriority` and `'priority'`: `commands.test.ts`'s [UI-61] case runs it with the fixture's properties (kept); the fixture's `priority` property stays.

## Sync impact

None for what is built (it writes nothing). Decision 1's setting is one synced row, the later write winning; one letter names one property by construction, so two devices can't bind it twice.

## Consequences

`P` can't jam the keys; a property renamed from `priority` loses `P` until the switch exists (decision 2), as before, but now visibly (it isn't offered) instead of jamming.

## Revisit if

A second letter is wanted (one setting per letter).
