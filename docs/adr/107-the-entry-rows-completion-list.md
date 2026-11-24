# 107. The entry row's completion list keeps its own keys (R-26)

- Status: **accepted (by owner, 2026-10-14, in conversation)**: option C, after A, B and C were shown again. Built (2026-10-14).
- Date: 2026-10-14

## Context

R-26's last item: "Comboboxes: Reka in `PickerDialog.vue`; a hand-rolled listbox in `EntryField.vue`, with its own positioning constants. Canonical: one combobox: Reka, or a shared listbox composable if Reka can't anchor to a caret." Measured 2026-10-14 in Reka 2.10.5 (`node_modules/reka-ui/dist`):

- **Reka can anchor to the caret.** `ComboboxAnchor` (and `PopoverAnchor`) take `reference`, a virtual element whose box floating-ui reads; the caret's box is the `.qe-anchor` span `EntryField` already draws in its mirror.
- **But Reka's combobox input handles keys on the element itself**, before the app's one dispatcher (ADR 102), which listens on the window: `ComboboxInput` (built on `ListboxFilter`) moves the highlight on ↑ ↓ **Home End**, and on Enter clicks the highlighted item with `stopPropagation`. In the entry row, Home and End move the caret in the task's text, and Enter, Tab and ⇧Tab have the row's own meanings ([CMD-27], [CMD-43]).
- **The entry row's list is already a combobox** in the accessible sense: its input has `role="combobox"`, `aria-autocomplete="list"`, `aria-expanded`, `aria-controls` and `aria-activedescendant`, and its keys are a declared keymap (`COMPLETION_KEYS`, ADR 102) the dispatcher runs, in [CMD-28]'s order with the tints' and the row's.
- What is its own beyond that: the placement (under the word, or above the row when there is more room; its left edge at least 8px from the window's left and 330px from its right, at most 360px tall, 12px from the window's top or bottom and 4px from the row), written inline in the component, untested. *Corrected when built: the list stops 8px from the window's top or bottom; the 12px was that and the 4px gap to the row together (see "Built").*

## Decision (the owner chose C)

- **A. Reka's combobox, anchored at the caret.** One combobox component, but its keys leave the dispatcher: Home and End move the highlight while the list is open (no longer the caret), and Enter on a highlighted item is Reka's. Amends ADR 102 and [CMD-43]. *Not recommended.*
- **B. Its own list and keys, placed by Reka's Popover anchored at the caret** (`PopoverAnchor :reference`, a non-modal `PopoverContent` that takes no focus and no keys). The positioning constants go to floating-ui's flip and shift; the placement may differ slightly from today's (rendered before building). Needs a prototype to check the Popover takes no keys and closes only when we say.
- **C (recommended). Its own list and keys, its placement a tested function.** `listPlacement(anchor, row, viewport, height)` in `packages/ui/src/logic/` with unit tests, the constants named there; nothing visible changes. R-26's combobox item is closed with this reason: the entry row's list is a different widget (an inline completion in free text, whose keys must stay in the one dispatcher), and the shared part, what each list offers, is already core's (`completionItems`) and ui's (`pickerList`).

## Built (2026-10-14), and what makes each part true

- **The placement is a tested function.** `listPlacement({ anchorLeft, row, viewport, contentHeight })` (`packages/ui/src/logic/list-placement.ts`) returns the list's left, top and tallest; `EntryField.vue`'s watcher passes it the caret mark's left edge (`.qe-anchor`), the input's box, the window's size and the drawn list's height, and binds the result as before. The numbers are named there: `LIST_MAX_HEIGHT` (360), `LIST_EDGE_MARGIN` (8, from any edge of the window), `LIST_ROW_GAP` (4), `LIST_RIGHT_ROOM` (330: the list's `max-width` of 320px and 10px). Read from the code before naming them, the inline 12 was the gap and the edge margin together, so the list stops 8px from the window's top or bottom (the Context's sentence is marked). The same arithmetic as before, so nothing visible changes. *Since 2026-11-24 (R-532):* the list measures its drawn width (`width: max-content`, between its two tokens) and reads `--overlay-edge` where it is drawn, its left edge kept inside by ui's `keptInside`, the drag ghost's rule; `LIST_EDGE_MARGIN` and `LIST_RIGHT_ROOM` and the test holding the copy are gone. Tests: `packages/ui/src/logic/list-placement.test.ts` (under, above, too tall either way, the edges, an undrawn list's height; each branch broken once fails it; since R-532 the list's drawn width and `--overlay-edge` are passed in, and the test that held `LIST_RIGHT_ROOM` to the token is gone with it); `tests/e2e/quick-entry.spec.ts` "[UI-68] the list opens under the word …" (a row low in the window gets the list above it, foot 4px over the row; a taller window, under it, 4px below; at the word both times; fails with the row or the caret wrong in `EntryField`).
- **Its keys stay in the dispatcher.** Unchanged: `COMPLETION_KEYS` (`packages/core/src/commands/keymaps.ts`) bound with `bindKeys` in `EntryField.vue` ([CMD-43]'s tests in `tests/e2e/quick-entry.spec.ts`, `edit-in-row.spec.ts`).
- **R-26's combobox item is closed** with this ADR's reason; `docs/architecture.md`'s "Comboboxes" row names the exception, and [UI-68] says the list opens above the row when there is more room there (the code did; the spec didn't say).

## Where this lives

- C: `packages/ui/src/logic/list-placement.ts` (new, with `list-placement.test.ts`), `EntryField.vue` calls it; `docs/architecture.md` §1 "Comboboxes" says the entry row's list is its own, by this ADR.
- B: `EntryField.vue` wraps its list in Reka's Popover; a story and a WebKit end-to-end run of [CMD-43]'s tests.

## Sync impact

None.

## Revisit if

Reka lets a combobox input leave chosen keys to the page (Home, End, Enter), or the entry row's list needs something Reka's gives (virtualising a long list).
