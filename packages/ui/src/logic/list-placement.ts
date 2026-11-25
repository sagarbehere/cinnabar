/**
 * Where the entry row's completion list goes ([UI-68], [CMD-43]; ADR 107): under the word
 * being completed, or above the row when there is more room there. The list is its own
 * widget, not the shared combobox, because its keys stay in the one dispatcher (ADR 102).
 */

import { keptInside } from './kept-inside';
import type { ShownBox } from './keyboard-inset';

/** The list's tallest. */
export const LIST_MAX_HEIGHT = 360;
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
  /** How wide the list is drawn (it is placed only once drawn). */
  width: number;
  /** The least room between the list and any edge of the window (`--overlay-edge`, read where it is drawn). */
  edge: number;
}

export interface ListPlacement {
  left: number;
  top: number;
  maxHeight: number;
}

/** The list's position and tallest, in window coordinates. */
export function listPlacement(o: ListPlacementInput): ListPlacement {
  const { anchorLeft, row, viewport, contentHeight, edge } = o;
  const left = keptInside(anchorLeft, o.width, viewport.width, edge);
  const below = viewport.bottom - row.bottom - LIST_ROW_GAP - edge;
  const above = row.top - viewport.top - LIST_ROW_GAP - edge;
  const height = Math.min(contentHeight ?? LIST_MAX_HEIGHT, LIST_MAX_HEIGHT);
  if (height <= below || below >= above) {
    return { left, top: row.bottom + LIST_ROW_GAP, maxHeight: Math.min(LIST_MAX_HEIGHT, below) };
  }
  return { left, top: row.top - LIST_ROW_GAP - Math.min(height, above), maxHeight: Math.min(LIST_MAX_HEIGHT, above) };
}
