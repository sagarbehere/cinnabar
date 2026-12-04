// [CMD-28] What Esc closes: the innermost thing open when its turn comes, which may be one a key queued
// before it opened after it was pressed (ADR 055: keys resolve at their turn); else the selection ([CMD-24]).
// And what any key queued that way does: one typed for a field that opened before its turn is no shortcut (`keyTurn`).
import { ESCAPE } from '@cinnabar/core';
import { innermost, typingOverlay, typingOverlayOpen, type Overlay, type OverlayState } from './state/overlays';
import { selectNothing } from './state/selection';

/** The part of the store's state Esc reads and clears. */
export interface EscState extends OverlayState {
  selection: readonly string[];
  /** Where a ⇧↑ ⇧↓ extension starts ([UI-74]). */
  anchor: string | null;
}

/** Closes the innermost thing open (`OVERLAYS`' order), else the selection. */
export function closeInnermost(s: EscState, closeScreen: () => void): void {
  const open = innermost(s);
  if (open) open.close(s, closeScreen);
  else selectNothing(s); // [UI-74] a later ⇧↑ ⇧↓ starts afresh
}

/** What a queued key reads at its turn: the state Esc reads, and whether the quick filter is open. */
export interface KeyTurnState extends EscState {
  quick: unknown;
}

/**
 * The keys that, behind characters typed ahead, act in the field at their turn (B-95, D101): its own key handlers hear
 * them (a picker's ↑ ↓, the entry row's ⇧Enter); Tab, ← → and the rest move the focus or the caret in ways not seen.
 */
const FIELD_KEYS_AHEAD = ['Enter', 'Shift+Enter', 'Backspace', 'Delete', 'ArrowUp', 'ArrowDown'] as const;
export type FieldKeyAhead = (typeof FIELD_KEYS_AHEAD)[number];
const isFieldKeyAhead = (keys: string): keys is FieldKeyAhead => (FIELD_KEYS_AHEAD as readonly string[]).includes(keys);

/** The keys that choose in a field: dropped behind a key the burst dropped (D101), and a later one needs characters of its own. */
export const CHOOSING: readonly FieldKeyAhead[] = ['Enter', 'Shift+Enter'];

/**
 * A key typed for a field, at its turn: a character goes in; one of FIELD_KEYS_AHEAD acts there when `acts`, but an
 * Enter behind a key the burst dropped (`afterDropped`: a Tab, a ←) chooses nothing the person didn't see (D101); anything else is dropped.
 */
function forField(key: { keys: string; text?: string; afterDropped: boolean }, acts: boolean): KeyTurn {
  if (key.text !== undefined) return { type: key.text };
  if (!acts || !isFieldKeyAhead(key.keys)) return 'drop';
  return key.afterDropped && CHOOSING.includes(key.keys) ? 'drop' : { press: key.keys };
}

/**
 * [CMD-28] What a queued key does at its turn: runs as a shortcut; goes into the field opened since it was pressed (a
 * character, B-58), or acts in it (Enter or ⌫ behind characters typed for it, B-95); `closed`, an Esc that closed the
 * innermost thing (it acted, so it is no key the burst dropped); or nothing.
 */
export type KeyTurn = 'run' | 'drop' | 'closed' | { type: string } | { press: FieldKeyAhead };

/**
 * [CMD-28] What a key does at its turn. When an overlay that takes typed keys is open (a question, a picker, the row
 * editor, the entry row), it was typed for that: an Esc closes the innermost thing; a character (`text`) goes into
 * it when it is a field, not a question (B-58, D63); behind characters typed for it (`afterTyped`), Enter and ⌫ act in
 * that field (B-95, D101), but an Enter behind a key the burst dropped (`afterDropped`, which the runner keeps) is dropped; anything else is dropped. A key pressed in a field (`fromField`) goes to the field that
 * has the focus at its turn, as one, whatever is open (B-95); but one pressed in an overlay's field (`pressedIn`) that closed
 * before its turn (an Esc or a picker's Enter before it, a click) acts on what is open at its turn, as it would had that field closed at once (B-192). Likewise for the quick filter's field
 * when the filter was opened or refocused after the key was pressed (`quickAtPress` and `quickNow`: the count of those
 * requests then and now, which never restarts), Esc aside. The filter stays open while the list is used, so a key
 * pressed after its field took the focus and left it runs as usual.
 */
export function keyTurn(
  s: KeyTurnState,
  closeScreen: () => void,
  key: {
    keys: string;
    text?: string;
    afterTyped?: boolean;
    afterDropped: boolean;
    /** Pressed in a field: the overlay that field belongs to, if any (a picker, the row editor, the entry row), as at the press. */
    fromField?: { pressedIn: Overlay | undefined };
    quickAtPress: number;
    quickNow: number;
  },
): KeyTurn {
  const typedFor = typingOverlay(s);
  if (typedFor) {
    if (key.keys === ESCAPE) {
      closeInnermost(s, closeScreen);
      return 'closed';
    }
    return typedFor.field ? forField(key, key.afterTyped === true) : 'drop';
  }
  // B-95 (review F1 of c045c61): a key pressed in a field (the quick filter's, a pane's) is the field's, never a shortcut
  // B-192: pressed in an overlay's field, and no such overlay is open now (an open one answered above): that field closed before its turn
  const fieldGone = key.fromField?.pressedIn !== undefined;
  if (key.fromField && !fieldGone && key.keys !== ESCAPE) return forField(key, true);
  if (!s.quick || key.quickNow === key.quickAtPress || key.keys === ESCAPE) return 'run';
  return key.text === undefined ? 'drop' : { type: key.text };
}

/**
 * [CMD-28] B-58 (D63): whether a character pressed on the list waits its turn for a field, given what the key scopes did
 * with it (`ran`, `kept` by a modal scope, or `none`). One no scope took waits; one a scope kept waits only when the
 * innermost overlay that takes typed keys is a field not yet focused (a picker, the row editor, the entry row), never
 * when a question, a dialog, a menu or a drag kept it: those keep their keys, as before (review F1 of c4226d6).
 */
export function typesAheadAtPress(outcome: 'ran' | 'kept' | 'none', s: OverlayState & { drag: unknown }): boolean {
  if (outcome === 'ran' || s.drag) return false;
  return outcome === 'none' || typingOverlay(s)?.field === true;
}

/**
 * [CMD-28] A screen's own Esc or Close (the editor's Cancel, Settings', Help's), at its turn: it closes the screen,
 * unless a question or a picker opened over it since it was pressed, which it closes instead (R-146 review F1).
 */
export function closeScreenAtItsTurn(s: EscState, closeScreen: () => void): void {
  if (typingOverlayOpen(s)) closeInnermost(s, closeScreen);
  else closeScreen();
}
