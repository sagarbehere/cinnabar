# 100. A view shows the default chips or its own (R-11 e)

- Status: **accepted (by owner, 2026-10-13, in conversation)**: the explicit model (sixteenth session); the editor's layout A with the chosen chips as pills and "+ Add" (A2); the Settings note naming the views as views; open question 1 (b), existing views read as default chips (ADR 090); open question 2 (a), the shared combobox built now as R-26's first piece; every other detail as written.
- Date: 2026-10-13
- Refined while building (2026-10-13): the note names up to four views in full, so it never says "and 1 more views".
- Amends: [PROP-13], [PROP-14], [UI-21]; ADR 008 (a view's display); R-11 (the architecture review's chip part).

## Context

Which chips a view's rows show is decided in four places (R-11): the store falls back to the properties marked `show_as_chip` whenever a view's `chip_props` is empty (`apps/app/src/store.ts`: the list, the editor's draft twice), and `createView` copies the marked properties into a new view's list ([PROP-13]). So a view can't be saved with no chips, and marking a property later changes every view whose list happens to be empty, but no other.

The owner chose (2026-10-13) an explicit model: each view either uses the **default chips**, which follow the properties' "Show as a chip by default" live (a property marked later shows), or has **chips chosen for this view**, its own list, which may be empty (no chips). A property's flag and each view's choice are separate values, so changing the flag writes no view (§4 rule 2).

## Decision

1. **Core decides which chips a view shows: one function**, `viewChips(view, properties)` in `packages/core/src/view-chips.ts` → the properties, in order: the chosen list (keys the schema no longer has left out) or, on default chips, the properties marked "Show as a chip by default" in their Settings order. The list and the editor's preview both ask it; the store's three fallbacks and `createView`'s copy go.
2. **Stored:** a new `view` column `chips` (`'default' | 'chosen'`), beside `chip_props` (the chosen keys, in row order). Default chips ignore `chip_props`, so switching to default and back keeps the list, and the switch writes one column (§4 rule 1). While ignored, the list refers to nothing (`settingsFields` counts it only for chosen chips): a property deleted from it neither flags the view ([PROP-12]) nor counts as a use; a rename still rewrites it ([PROP-06]), so switching back finds the renamed key. A view row whose `chips` isn't one of the two reads as default chips (a tolerant reader, §4 rule 3); `viewProblems` doesn't flag it.
3. **New views** (the editor's New view, "Pin as view", built-in views and their reset) start on default chips with an empty list. "Save as view" from the quick filter copies the open view's choice and list.
4. **The editor** ([UI-21], layout A, A2): "Show on each row" has two radio buttons, "Default chips" and "Chosen for this view".
   - Default chips: the default properties as muted pills, not editable, and the note "The properties set to “Show as a chip by default” in Settings → Properties."
   - Chosen for this view: the chosen properties as pills in the order the row shows them, each with × to remove it; "+ Add" opens a list of the other properties that typing narrows, where Enter adds the highlighted one. A pill is moved by dragging it or, focused, with ⌥← and ⌥→; ⌫ removes the focused pill.
   - Switching to "Chosen for this view" starts from the list the view kept, or, when it has none, from the current default chips, so nothing on the rows changes until you change it.
5. **Settings → Properties** ([PROP-13]): the checkbox reads "Show as a chip by default", with a note in full sentences that names the views as views:
   - on, with views that choose their own: "Priority appears as a chip on tasks in every view that uses the default chips. The Deep work and Errands views choose their own chips, so this setting doesn't change them." (up to four views named in full; more: "The Deep work, Errands, Calls and 4 more views …");
   - on, with none: "Priority appears as a chip on tasks in every view. (A view can choose its own chips in its editor.)";
   - off, with views that choose their own: "Views that use the default chips don't show Priority. The Deep work and Errands views choose their own chips, so this setting doesn't change them.";
   - off, with none: "No view shows Priority as a chip. (A view can choose its own chips in its editor.)".

   Core words it (`chipDefaultNote`, beside `viewChips`; R-13), and `plural` counts the "N more".

## Settled questions

1. **What an existing view reads as** (the owner chose (b), 2026-10-13): a view without a `chips` value reads as default chips, whatever its list (ADR 090: no rule kept for data from before this ADR). Views whose chips were edited by hand show the defaults until their chips are chosen again in the editor. The alternative, reading a non-empty list as chosen, kept nothing visible from changing but would have lived in the reader for good.
2. **The "+ Add" list** (the owner chose (a)): the shared combobox (`docs/architecture.md` §1, "Comboboxes", Reka's Combobox) is built now, as R-26's first piece, and this is its first user. The alternative was a plain list replaced in R-26.

## What makes each rule true

- Decision 1: `viewChips` in `packages/core/src/view-chips.ts`, with unit tests (`view-chips.test.ts`: default chips follow a property marked later; a chosen empty list shows none; an unknown key is left out; the order is the list's); signature `default-chips` in `scripts/arch/signatures.ts` (`show_as_chip` read outside core's owner). `tests/e2e/chips.spec.ts`: a property marked on another device shows in a view on default chips and not in one with its own.
- Decision 2: the column in `packages/storage/src/schema.ts` (and the snapshot), `decodeView` in `packages/core/src/views.ts`; a two-replica test (`tests/sync/`): one device switches a view to default while the other edits its list, and both end on default with the edited list.
- Decision 3: `createView`, `pinTaskAsView`, `seedNewAccount`, `resetView` and `quick.save`, with unit tests in `packages/core/src/operations/views.test.ts`.
- Decision 4: the session (`packages/ui/src/logic/view-editor.ts`: `setChips(mode)`, `addChip`, `removeChip`, `moveChip`), with unit tests; `ViewEditor.vue`; the keys through the keymap; `tests/e2e/view-editor.spec.ts` by keyboard.
- Settled question 2: the shared combobox in `packages/ui/src/components/` with its logic in a `.ts` module and unit tests, and a story ([UI-28]).
- Decision 5: `chipDefaultNote` with unit tests (each of the four cases, "and N more"); `PropertySettings.vue`.

## Where this lives

[PROP-13], [PROP-14], [UI-21] (`docs/spec/`); `docs/architecture.md` §1, a row "Which chips a view shows"; R-11's Status line.
