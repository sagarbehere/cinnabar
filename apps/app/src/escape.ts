// [CMD-28] What Esc closes: the innermost thing open when its turn comes, which may be one a key queued
// before it opened after it was pressed (ADR 055: keys resolve at their turn); else the selection ([CMD-24]).
// And what any key queued that way does: one typed for a field that opened before its turn is no shortcut (`keyTurn`).
import { ESCAPE } from '@cinnabar/core';
import { innermost, OVERLAYS, typingOverlayOpen, type OverlayState } from './state/overlays';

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
  else Object.assign(s, { selection: [], anchor: null }); // [UI-74] a later ⇧↑ ⇧↓ starts afresh
}

/** What a queued key reads at its turn: the state Esc reads, and whether the quick filter is open. */
export interface KeyTurnState extends EscState {
  quick: unknown;
}

/** [CMD-28] What a queued key does at its turn: runs as a shortcut; goes into the field opened since it was pressed (a character, B-58); or nothing. */
export type KeyTurn = 'run' | 'drop' | { type: string };

/**
 * [CMD-28] What a key does at its turn. When an overlay that takes typed keys is open (a question, a picker, the row
 * editor, the entry row), it was typed for that: an Esc closes the innermost thing; a character (`text`) goes into
 * it when it is a field, not a question (B-58, D63); anything else is dropped. Likewise for the quick filter's field
 * when the filter was opened or refocused after the key was pressed (`quickAtPress` and `quickNow`: the count of those
 * requests then and now, which never restarts), Esc aside. The filter stays open while the list is used, so a key
 * pressed after its field took the focus and left it runs as usual.
 */
export function keyTurn(s: KeyTurnState, closeScreen: () => void, key: { keys: string; text?: string; quickAtPress: number; quickNow: number }): KeyTurn {
  const typedFor = OVERLAYS.find((o) => o.takesTyped && o.isOpen(s));
  if (typedFor) {
    if (key.keys === ESCAPE) closeInnermost(s, closeScreen);
    return key.keys !== ESCAPE && key.text !== undefined && typedFor.field ? { type: key.text } : 'drop';
  }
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
  return outcome === 'none' || OVERLAYS.find((o) => o.takesTyped && o.isOpen(s))?.field === true;
}

/**
 * [CMD-28] A screen's own Esc or Close (the editor's Cancel, Settings', Help's), at its turn: it closes the screen,
 * unless a question or a picker opened over it since it was pressed, which it closes instead (R-146 review F1).
 */
export function closeScreenAtItsTurn(s: EscState, closeScreen: () => void): void {
  if (typingOverlayOpen(s)) closeInnermost(s, closeScreen);
  else closeScreen();
}
