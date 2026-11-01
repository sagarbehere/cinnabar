/**
 * Where the entry row's completion list goes ([UI-68], [CMD-43]; ADR 107): under the word
 * being completed, or above the row when there is more room there. The list is its own
 * widget, not the shared combobox, because its keys stay in the one dispatcher (ADR 102).
 */

import type { ShownBox } from './keyboard-inset';

/** The list's tallest. */
export const LIST_MAX_HEIGHT = 360;
/** The least room between the list and any edge of the window. */
const LIST_EDGE_MARGIN = 8;
/** The room kept to the right of the list's left edge: its widest (`--completion-max-width` in tokens.css) and 10px to spare. */
export const LIST_RIGHT_ROOM = 330;
/** The gap between the list and the row. */
const LIST_ROW_GAP = 4;

export interface ListPlacementInput {
  /** The left edge of the caret's mark (`.qe-anchor`). */
  anchorLeft: number;
  /** The row's input: its top and bottom. */
  row: { top: number; bottom: number };
  /** What the person sees of the window (`shownFrom`): the list stays inside it, above the on-screen keyboard. */
  viewport: ShownBox;
  /** How tall the list's content is, once drawn; unknown before. */
  contentHeight: number | undefined;
}

export interface ListPlacement {
  left: number;
  top: number;
  maxHeight: number;
}

/** The list's position and tallest, in window coordinates. */
export function listPlacement({ anchorLeft, row, viewport, contentHeight }: ListPlacementInput): ListPlacement {
  const left = Math.max(LIST_EDGE_MARGIN, Math.min(anchorLeft, viewport.width - LIST_RIGHT_ROOM));
  const below = viewport.bottom - row.bottom - LIST_ROW_GAP - LIST_EDGE_MARGIN;
  const above = row.top - viewport.top - LIST_ROW_GAP - LIST_EDGE_MARGIN;
  const height = Math.min(contentHeight ?? LIST_MAX_HEIGHT, LIST_MAX_HEIGHT);
  if (height <= below || below >= above) {
    return { left, top: row.bottom + LIST_ROW_GAP, maxHeight: Math.min(LIST_MAX_HEIGHT, below) };
  }
  return { left, top: row.top - LIST_ROW_GAP - Math.min(height, above), maxHeight: Math.min(LIST_MAX_HEIGHT, above) };
}
