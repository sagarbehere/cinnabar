# 107. The entry row's completion list keeps its own keys (R-26)

- Status: **proposed** (2026-10-14). Not yet seen by the owner: all of it.
- Date: 2026-10-14

## Context

R-26's last item: "Comboboxes: Reka in `PickerDialog.vue`; a hand-rolled listbox in `EntryField.vue`, with its own positioning constants. Canonical: one combobox: Reka, or a shared listbox composable if Reka can't anchor to a caret." Measured 2026-10-14 in Reka 2.10.5 (`node_modules/reka-ui/dist`):

- **Reka can anchor to the caret.** `ComboboxAnchor` (and `PopoverAnchor`) take `reference`, a virtual element whose box floating-ui reads; the caret's box is the `.qe-anchor` span `EntryField` already draws in its mirror.
- **But Reka's combobox input handles keys on the element itself**, before the app's one dispatcher (ADR 102), which listens on the window: `ComboboxInput` (built on `ListboxFilter`) moves the highlight on ↑ ↓ **Home End**, and on Enter clicks the highlighted item with `stopPropagation`. In the entry row, Home and End move the caret in the task's text, and Enter, Tab and ⇧Tab have the row's own meanings ([CMD-27], [CMD-43]).
- **The entry row's list is already a combobox** in the accessible sense: its input has `role="combobox"`, `aria-autocomplete="list"`, `aria-expanded`, `aria-controls` and `aria-activedescendant`, and its keys are a declared keymap (`COMPLETION_KEYS`, ADR 102) the dispatcher runs, in [CMD-28]'s order with the tints' and the row's.
- What is its own beyond that: the placement (under the word, or above the row when there is more room; its left edge at least 8px from the window's left and 330px from its right, at most 360px tall, 12px from the window's top or bottom and 4px from the row), written inline in the component, untested.

## Decision (proposed; the owner chooses)

- **A. Reka's combobox, anchored at the caret.** One combobox component, but its keys leave the dispatcher: Home and End move the highlight while the list is open (no longer the caret), and Enter on a highlighted item is Reka's. Amends ADR 102 and [CMD-43]. *Not recommended.*
- **B. Its own list and keys, placed by Reka's Popover anchored at the caret** (`PopoverAnchor :reference`, a non-modal `PopoverContent` that takes no focus and no keys). The positioning constants go to floating-ui's flip and shift; the placement may differ slightly from today's (rendered before building). Needs a prototype to check the Popover takes no keys and closes only when we say.
- **C (recommended). Its own list and keys, its placement a tested function.** `listPlacement(anchor, row, viewport, height)` in `packages/ui/src/logic/` with unit tests, the constants named there; nothing visible changes. R-26's combobox item is closed with this reason: the entry row's list is a different widget (an inline completion in free text, whose keys must stay in the one dispatcher), and the shared part, what each list offers, is already core's (`completionItems`) and ui's (`pickerList`).

## Where this lives

- C: `packages/ui/src/logic/list-placement.ts` (new, with `list-placement.test.ts`), `EntryField.vue` calls it; `docs/architecture.md` §1 "Comboboxes" says the entry row's list is its own, by this ADR.
- B: `EntryField.vue` wraps its list in Reka's Popover; a story and a WebKit end-to-end run of [CMD-43]'s tests.

## Sync impact

None.

## Revisit if

Reka lets a combobox input leave chosen keys to the page (Home, End, Enter), or the entry row's list needs something Reka's gives (virtualising a long list).
