# 190. Notes as a chip: a built-in field a row can show

- Status: **accepted (by owner, 2026-11-03, in conversation)**: the approach agreed when the owner asked for it (B-112), and points A and B answered: (a) among the chips, and on by default.; amended by ADR 206 (its chip box on the panel)
- Date: 2026-11-03

## Context

A task with notes looks the same in the list as one without (the owner's iPhone, 2026-11-03). Other apps draw a small notes mark on such a row. Cinnabar already has a generic way for a row to show a field: chips ([PROP-13], [PROP-14], ADR 100). A view shows either the default chips (each property marked "Show as a chip by default", live) or its own chosen list (`chip_props`, property keys in order). Only custom properties can be chips today: `viewChips` reads `PropertyDef`s, and `show_as_chip` is a column of the property row. Built-in fields aren't property rows. Settings → Properties lists them from the field catalogue (`BUILTIN_FIELDS`, packages/filter/src/fields.ts), and their one editable setting, "Inherited by subtasks" ([PROP-17]), is a catalogue flag (`inherit: { byDefault }`) with one synced setting row per field (`inherited:<field>`, ADR 084).

## Decision

1. **A built-in field can be a chip.** The catalogue gains `chip?: { byDefault: boolean; look: 'icon' }`. Only Notes has it now (`byDefault: true`). Another built-in could join later by its catalogue entry alone.
2. **Its "Show as a chip by default" is a synced setting row per field**, `chip:<field>` (as `inherited:<field>`: one row per value, §4 rule 2). Unset means the catalogue's default. Settings → Properties shows the checkbox on Notes' row, with [PROP-13]'s note. A command sets it (`settings.setBuiltinChip`), undoable.
3. **The chip lists take the field's key.** A view's chosen chips (`chip_props`) may hold `notes` beside property keys. `viewChips` resolves a key to a property or to a chip-able built-in, so the view editor's *+ Add* offers Notes, ⌥← ⌥→ and the finger's arrows move it, and × removes it, all as for a property. In the default chips, the built-ins marked come first, then the properties, in Settings order. A stored key that names neither is left out, as today (a tolerant reader, lesson 6).
4. **How it looks:** a chip with a small notes icon and no text, on a task whose notes hold more than white space. Its tooltip and accessible name are "Has notes". It sits in the row's chip order where the view's chips go ([UI-08]). Under a finger it is shown, not pressed, as a row's tag chip is ([UI-66]).
5. **What it reads:** the row's own notes, which the list's rows already load (`tasks_v` holds every task column): no new column or query (as built; the first draft proposed a `has_notes` column, which turned out not needed).

## The owner's answers (2026-11-03)

- **A. Where on the row:** among the view's chips (decision 4), not an icon after the title.
- **B. Default:** on for every view that uses the default chips (decision 1's `byDefault: true`).

## Consequences

- One new kind of chip key, so every reader of `chip_props` must accept a built-in's key: `viewChips`, the view editor's chooser, the import's checks of a view (`viewProblems`), and the views' JSON column test (`json-columns.test.ts`, an approved whole value already).
- Two devices toggling Notes' default write the same one-row setting, last write wins, as for "Inherited by subtasks".
- A rename of a property to `notes` is already refused (a built-in's key is reserved), so a chosen key can't mean two things.

## Where this lives (when built)

- Spec: [PROP-13], [PROP-14], [UI-08], [UI-21] (the chooser), [PROP-04] (Notes' row in Settings).
- `packages/filter/src/fields.ts` (the catalogue flag); `packages/core/src/view-chips.ts` (`viewChips`, `chipChoices`); `packages/core/src/settings.ts` (`chip:<field>`, beside `inheritedKey`); `packages/core/src/operations/settings.ts` (`setBuiltinChip`); `rowChips` (`packages/ui/src/logic/format.ts`, the chip); `Chip.vue` (an icon chip); `Icon.vue` (`notes`, Lucide's StickyNote); Settings → Properties' built-in row (`PropertySettings.vue`, `builtinPropertyRows`).

## Sync impact

One new synced setting row per chip-able built-in (`chip:notes`), written by one command, a scalar (§4 rule 2). `chip_props` stays an owner-approved whole value (ADR 084 decision 2); it may now hold `notes`. Nothing is written at start-up; an unset row reads as the catalogue's default.
