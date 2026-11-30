// [CMD-33] ADR 242: whether the open list's rows changed between two loads of it, so a click aimed at them as they
// were is ignored for `CLICK_GUARD_MS`: a row appeared, left, or changed place.

/** A row of the outline as drawn: its task, and the group it is drawn in (a task can be drawn in several, [FILT-14]). */
export interface PlacedRow {
  id: string;
  groupValue?: unknown;
}

const placeOf = (r: PlacedRow) => `${r.id}\u0000${String(r.groupValue ?? '')}`;

/** ADR 242 decision 2: whether `now` differs from `was` in its rows or their order (nothing drawn before: no). */
export function rowsMoved(was: readonly PlacedRow[], now: readonly PlacedRow[]): boolean {
  if (!was.length) return false;
  return was.length !== now.length || was.some((r, i) => placeOf(r) !== placeOf(now[i]!));
}
