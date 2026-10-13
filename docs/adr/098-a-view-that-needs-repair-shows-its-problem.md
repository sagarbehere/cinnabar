# 098. A view that needs repair shows its problem, and opens in the editor to be fixed

- Status: **accepted (by owner, 2026-10-13, in conversation)**: the first of three options (show the problem; the editor writes the missing field's value as "?")
- Date: 2026-10-13
- Amends: [PROP-18] (what such a view's header, its Settings row and the editor show)

## Context

Writing R-12's test for the header's count of a view that needs repair ([PROP-12]) found that opening such a view throws in a render: `formatFilter` (`packages/filter/src/format.ts`) throws `Unknown field "energy"` for a condition whose property was deleted, and the header's filter pill (`filterSummary`), each row of Settings → Views and the view editor's text all format the stored filter. So the header kept the previous view's count, Settings → Views stopped drawing, and the editor, the one place to repair the view, couldn't open it: against [PROP-18] ("never affects the rest of the app"). It is the bug pattern I in the guidance log (one broken item stopping everything), and it predates R-12.

A filter stores a select's value as the option's id ([FILT-06]), so once the property is gone the label is lost: writing the value "as stored" would show a 22-character id.

## Decision

1. **The header's filter pill and the view's row in Settings → Views show the view's problem in place of its filter:** "Needs repair: Unknown field "energy".", the same words as the sidebar's tooltip ([PROP-12]), from one function.
2. **The view editor opens such a view on its Text tab, with the rule written out and a missing field's value as "?"**: `open & energy = ?` (the field by its stored name; `no energy` and `has energy` need no value). A drop or add rule on such a field shows its value as "?" too. The text doesn't read, so the editor shows why; saving refuses until it reads, as it already does for any view with a problem (`checkView`). Nothing is changed until the person saves.
3. **Formatting a filter never throws on a field the schema doesn't have.** Any reader of a stored filter (the pill, Settings, the editor, the Builder) can meet one, since sync and a property's deletion can leave it there (§4 rule 3).

## What makes each rule true

- Rule 3: `formatFilter` writes a condition on an unknown field as `<field> <op> ?` (`packages/filter/src/format.ts`), with a test for each operator kind (`format.test.ts`).
- Rule 1: `needsRepairText(problem)` (core, `packages/core/src/commands/view-words.ts`, with the other view wording) and `viewSummary(problem, filter, schema, groupBy)` (`packages/ui/src/logic/format.ts`, tested in `format.test.ts`); the store passes the view's first `viewProblems` reason for the header and for Settings → Views, and `SidebarLink.vue`'s tooltip uses `needsRepairText` too.
- Rule 2: `openViewEditor` opens the Text tab when the view has a problem; `ViewEditor.vue` reads its first text at once (`filterTextProblem`, `packages/ui/src/logic/editor.ts`), so the error shows and Save is off from the start, and "unsaved changes" compares the text with the one it opened with ([UI-67]: leaving an untouched view never asks); `ruleValueText` (`packages/ui/src/logic/editor.ts`, tested in `editor.test.ts`) writes a rule's value on a missing field as "?"; the end-to-end test (`tests/e2e/broken-view.spec.ts`) opens the view, reads the pill and the header's count ([UI-04], R-12 review note), opens Settings → Views and the editor, sees `energy = ?` and that Save is refused.

## Where this lives

[PROP-18] in `docs/spec/properties.md`; the owners above; the guidance log's entry for 2026-10-13.
