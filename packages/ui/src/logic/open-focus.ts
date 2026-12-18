// A dialog that opens with itself focused, not its first field, so no text field raises a phone's on-screen keyboard over
// it until one is tapped: the repeat builder under a finger ([UI-102]) and a phone's date picker ([UI-121], ADR 261).
// Reka's dialog focuses its first focusable element as it opens unless its `open-auto-focus` event is prevented.

/** Prevents Reka's focus on opening (`open-auto-focus`) and focuses the dialog element (`tabindex="-1"`) instead. */
export function focusSheetInstead(opening: Event, sheet: HTMLElement | undefined): void {
  opening.preventDefault();
  sheet?.focus();
}
