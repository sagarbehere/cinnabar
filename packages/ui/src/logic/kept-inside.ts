/**
 * [UI-18] [UI-68] Where a floating thing's left edge goes (a drag's ghost, the entry row's completion list), `width` wide as
 * drawn, wanting `x`: there, unless it would cross the window's right edge less `edge`; then left of it, but never past
 * the left edge's `edge`. The one rule for both; each reads `edge` from the `--overlay-edge` token where it is drawn.
 */
export const keptInside = (x: number, width: number, window: number, edge: number): number =>
  Math.max(edge, Math.min(x, window - edge - width));
