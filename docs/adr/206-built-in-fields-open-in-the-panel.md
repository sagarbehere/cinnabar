# 206. A built-in field opens in Settings → Properties' panel, its locked parts as text

- Status: accepted (by owner, 2026-11-14, in conversation: "Go with A", the panel shown for a built-in field, its name and type locked as text with the reason beside them, its two settings as sentences, and how it is typed in quick entry and written in filters); the details below (the cursor, the first selection, the phone) accepted (by owner's delegation, 2026-10-20)
- Date: 2026-11-14
- Amends: [PROP-04] (its settings on the panel, not boxes on its row), [PROP-19] (built-in fields are selectable; `↑ ↓` go through them), [PROP-13] (the chip sentence for a built-in field too), ADR 190 and ADR 201 (where a built-in's chip box is drawn)

## Context

The owner, looking at Settings → Properties on the Mac: the built-in rows squeeze two tiny boxes, ↳ and "chip", beside each name, so "Due date" wraps and "Deadline" runs into its type, a paragraph above the list explains the two glyphs, the boxes don't line up between rows that have one and rows that have both, and the panel beside it says "Choose a property, or create one." with a third of the screen empty. A custom property opens in the panel; a built-in field does nothing. Three options were shown: (A) a built-in field opens in the same panel, its locked parts frozen; (B) one table across the width for the built-ins; (C) a group row that opens that table in the panel. The owner chose A.

## Decision

1. **A built-in row opens the panel** as a custom property's does. The row shows its name and type only; the paragraph above the built-ins and the two boxes on the rows go.
2. **The panel for a built-in field:** its name as the title and "Built in" beside it; *Name* and *Type* as text, each with why it can't change ("can't be renamed", "can't be changed": the app depends on it, [PROP-04]); how it is written: in filters by its key (`due`), in quick entry by its marker (`/due`) where it has one ([CMD-37]); then, where it has them, its two settings as the boxes a property's panel has, in the same words: *Show as a chip by default* with the sentence under it ([PROP-13], `chipDefaultNote`), then *Inherited by subtasks (a subtask without its own value takes its parent's)* ([PROP-17]). No delete box. *(As built, review F2 of 836dbc5: the facts before the boxes, and a property's words, so the two panels say a setting one way.)*
3. **The cursor goes through every row** ([PROP-19], [UI-74]): your properties, then the built-in fields; `↑ ↓` move through all of them. The first row is selected when the tab opens, as now; with none of your own, the first built-in field, so the panel is never empty.
4. **The phone** ([UI-87]) gets it as it gets a custom property: a tap on the row opens the panel as its own screen, Back returns to the list.
5. **The selection** is a custom property's id or a built-in field's name, never both; a built-in field's name never changes, so it needs no repair when the list changes.

## Consequences

- A built-in setting takes one tap more to change, and reads as a sentence instead of a glyph and a legend.
- The panel teaches what nothing else shows: a field's key in filters and its marker in quick entry.
- The tests that ticked the boxes on the rows tick them on the panel.

## Where this lives

- `packages/ui/src/components/PropertySettings.vue` (the list), `packages/ui/src/components/BuiltinFieldPanel.vue` (the panel); `packages/ui/src/logic/fields.ts` (`builtinPropertyRows`: the key and the marker from the field catalogue).
- `apps/app/src/state/property-settings.ts` (the selection and the cursor).

## Sync impact

None: the two settings are the synced rows they were ([PROP-17], [PROP-13]); only where they are drawn changes.
