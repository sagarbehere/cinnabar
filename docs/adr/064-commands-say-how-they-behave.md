# 064. Commands say how they behave on screen; the store reads that, not lists of ids (R-28 unit 4)

- Status: accepted (by owner, 2026-10-10, in conversation: the names `screen` and `lingers`, and rule 3's pickers that remember their command); amended by ADR 102
- Date: 2026-10-10
- Amends: ADR 013 (a command carries what the app needs to know about it beyond its keys)

## Context

Unit 4 of ADR 060's plan. The store decides how to treat a command by its id, in four places (read 2026-10-10):

- **`STAYS_ON_SCREEN`** (`store.ts:63-64`): `palette.open`, `edit.undo`, `edit.redo`, `selection.up`, `selection.down`, `detail.close`, and every id starting `trash.` or `help.`, act on the screen they're run from (the Trash, Help). Any other command first goes back to the list.
- **`TRASH_KEYS`** (`:66`): which keys work while the Trash is open ([CMD-32]): the above, plus `view.jump.*` and `settings.open`, which go somewhere else.
- **`lingersAfterEdit`** (`:1189-1192`, [UI-46]): any id starting `task.` lingers, except six listed ones and `task.moveTo` with a view. So a new `task.*` command lingers unless someone remembers to list it.
- **`onPick`** (`:1042-1110`): a map from each picker kind to the command that opened it (`do_date` → `task.setDoDate`, `move` → `task.moveTo`, …).

A new command must be added to the right lists by hand, and nothing checks that it was. The registry already holds each command's keys, `when` and `palette`.

## Decision

1. **`screen`** on a command: `'stays'` (acts on the screen it is run from: the Trash's and Help's own commands, the palette, undo and redo, moving the selection, closing the pane), `'goes'` (goes somewhere else: `view.jump.*`, `settings.open`; its key works on every screen), or absent (a list command: from the Trash or Help it first goes back to the list, and its key doesn't work in the Trash). `STAYS_ON_SCREEN` and `TRASH_KEYS` go; the store reads `registry.get(id)?.screen`.
2. **`lingers`** on a command ([UI-46]): `true`, `false`, or a function of the arguments (`task.moveTo`: not with a view). Every command whose id starts `task.` must declare it, with no default, so a new one has to decide; a core test checks that. `lingersAfterEdit` goes.
3. **A picker remembers the command that opened it**, and a pick runs that command with the picked value. The command already opens its picker (`ui.openPicker(kind)`); the store records which command was running then. The kind-to-command map in `onPick` goes (the palette, which runs the command picked, and the two-step property picker keep their own handling). No new field is needed for this.

### What makes each rule true

- Rule 1: the `Command` type has `screen?: 'stays' | 'goes'`; the store has no id list (the ownership signature `command-id-list` counts a `Set` or array of command-id literals in `apps/` and `packages/ui`); E2E keeps [CMD-32]'s Trash-keys test.
- Rule 2: `lingers` on the `Command` type; a core test fails for a `task.*` command without it, naming the command.
- Rule 3: `state.picker` holds the command id; `onPick` names no `task.*` id (the same signature).

## Where this lives

- `packages/core/src/commands/registry.ts` (`Command`), `defaults.ts` (each command's `screen` and `lingers`), `apps/app/src/store.ts` (`runNow`, `runKey`, `onPick`).
- The "Commands" row of `docs/architecture.md` §1 (metadata built).
- Search for [UI-46], [CMD-32] in tests and code before building: their behaviour doesn't change.

## Sync impact

None.

## Consequences

- A new command states how it behaves where it is declared; forgetting `lingers` fails a test instead of lingering by accident.
- The agent (Phase 4) can read the same metadata.

## Revisit if

A command needs a behaviour that depends on more than its arguments (then a function of the context, like `when`).
