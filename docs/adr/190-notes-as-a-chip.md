# 190. Notes as a chip: a built-in field a row can show

- Status: **proposed** (B-112; the owner asked for it on 2026-11-03 in conversation and agreed to the approach: a built-in field can be a chip, Notes drawn as an icon, a default chip at first. The points below wait for the owner's yes.)
- Date: 2026-11-03

## Context

A task with notes looks the same in the list as one without (the owner's iPhone, 2026-11-03). Other apps draw a small notes mark on such a row. Cinnabar already has a generic way for a row to show a field: chips ([PROP-13], [PROP-14], ADR 100). A view shows either the default chips (each property marked "Show as a chip by default", live) or its own chosen list (`chip_props`, property keys in order). Only custom properties can be chips today: `viewChips` reads `PropertyDef`s, and `show_as_chip` is a column of the property row. Built-in fields aren't property rows. Settings → Properties lists them from the field catalogue (`BUILTIN_FIELDS`, packages/filter/src/fields.ts), and their one editable setting, "Inherited by subtasks" ([PROP-17]), is a catalogue flag (`inherit: { byDefault }`) with one synced setting row per field (`inherited:<field>`, ADR 084).

## Decision (proposed)

1. **A built-in field can be a chip.** The catalogue gains `chip?: { byDefault: boolean; look: 'icon' }`. Only Notes has it now (`byDefault: true`). Another built-in could join later by its catalogue entry alone.
2. **Its "Show as a chip by default" is a synced setting row per field**, `chip:<field>` (as `inherited:<field>`: one row per value, §4 rule 2). Unset means the catalogue's default. Settings → Properties shows the checkbox on Notes' row, with [PROP-13]'s note. A command sets it (`settings.setBuiltinChip`), undoable.
3. **The chip lists take the field's key.** A view's chosen chips (`chip_props`) may hold `notes` beside property keys. `viewChips` resolves a key to a property or to a chip-able built-in, so the view editor's *+ Add* offers Notes, ⌥← ⌥→ and the finger's arrows move it, and × removes it, all as for a property. In the default chips, the built-ins marked come first, then the properties, in Settings order. A stored key that names neither is left out, as today (a tolerant reader, lesson 6).
4. **How it looks:** a chip with a small notes icon and no text, on a task whose notes hold more than white space. Its tooltip and accessible name are "Has notes". It sits in the row's chip order where the view's chips go ([UI-08]). Under a finger it is shown, not pressed, as a row's tag chip is ([UI-66]).
5. **What it reads:** the list's row query gains `has_notes` (`notes IS NOT NULL AND trim(notes) <> ''`), so no row loads its notes' text. It is computed in SQL beside the row's other columns and costs nothing measurable at 10,000 tasks (measured before the commit, as ADR 186 asks).

## Open points for the owner

- **A. Where on the row.** (a) Among the view's chips, at the row's right, as decided above: the framework's own place, ordered with the other chips. (b) A small icon right after the title, as Things draws it, and not a chip a view can move or remove. Recommended: **(a)**. It is what was asked for ("use that framework"), each view can leave it out, and it needs no second mechanism.
- **B. Default on for everyone?** Recommended: **yes**, as agreed. A view that chooses its own chips doesn't get it until added there ([PROP-14], unchanged).

## Consequences

- One new kind of chip key, so every reader of `chip_props` must accept a built-in's key: `viewChips`, the view editor's chooser, the import's checks of a view (`viewProblems`), and the views' JSON column test (`json-columns.test.ts`, an approved whole value already).
- Two devices toggling Notes' default write the same one-row setting, last write wins, as for "Inherited by subtasks".
- A rename of a property to `notes` is already refused (a built-in's key is reserved), so a chosen key can't mean two things.

## Where this lives (when built)

- Spec: [PROP-13], [PROP-14], [UI-08], [UI-21] (the chooser), [PROP-04] (Notes' row in Settings).
- `packages/filter/src/fields.ts` (the catalogue flag); `packages/core/src/view-chips.ts` (`viewChips`, `chipChoices`); `packages/core/src/settings.ts` (`chip:<field>`, beside `inheritedKey`); `packages/core/src/operations/settings.ts` (`setBuiltinChip`); the row query's `has_notes`; `Chip.vue` (an icon chip); `Icon.vue` (a notes icon, if none fits).

## Sync impact

One new synced setting row per chip-able built-in (`chip:notes`), written by one command, a scalar (§4 rule 2). `chip_props` stays an owner-approved whole value (ADR 084 decision 2); it may now hold `notes`. Nothing is written at start-up; an unset row reads as the catalogue's default.
