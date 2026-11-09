// The list as drawn, for the moves that follow it (ADR 166, Q79): several tasks move in the order the list draws
// them, indent goes under the task drawn above, and a move among siblings passes the one drawn next to it. The
// app's rows (`ListRow`) are these as they are.

/**
 * A row of the list as drawn: a heading, which starts a group, or a task at its depth; `timed`, in the "At a time" section
 * ([VIEW-20]), where its time decides its place: such a row bounds the moves as a heading does, and moves by none of them.
 */
export type DrawnRow = { readonly kind: 'heading' } | { readonly kind: 'task'; readonly id: string; readonly depth: number; readonly timed?: boolean | undefined };

/** [VIEW-20] The tasks drawn first in the "At a time" section, in one pass: their time decides their place, so they move by their parent only. */
export function drawnTimedAll(drawn: readonly DrawnRow[]): Set<string> {
  const seen = new Set<string>();
  const timed = new Set<string>();
  for (const r of drawn) {
    if (r.kind !== 'task' || seen.has(r.id)) continue;
    seen.add(r.id);
    if (r.timed) timed.add(r.id);
  }
  return timed;
}

/** [VIEW-20] [CMD-09] Whether `id` is drawn first in the "At a time" section (one task; for several, `drawnTimedAll`). */
export const drawnTimed = (drawn: readonly DrawnRow[], id: string): boolean => drawnTimedAll(drawn).has(id);

/** Where each task is first drawn. */
function firstRows(drawn: readonly DrawnRow[]): Map<string, number> {
  const at = new Map<string, number>();
  drawn.forEach((r, i) => {
    if (r.kind === 'task' && !at.has(r.id)) at.set(r.id, i);
  });
  return at;
}

/** [CMD-08] [CMD-11] [TREE-06] `ids` in the order of their first drawn rows; ids not drawn after them, as they came. */
export function drawnOrder(drawn: readonly DrawnRow[], ids: readonly string[]): string[] {
  const at = firstRows(drawn);
  const place = (id: string) => at.get(id) ?? Number.POSITIVE_INFINITY;
  return [...ids].sort((a, b) => place(a) - place(b)); // stable: undrawn ones keep their order
}

/**
 * [CMD-08] [CMD-09] The nearest task drawn above (-1) or below (1) `id`'s first row at its depth that isn't `moving`, with no
 * shallower row and no heading or section row between (a heading starts a group, [VIEW-20]); null when there is none. Above is where indent puts
 * a task; either is the neighbour a move among siblings passes.
 */
export function drawnNeighbour(drawn: readonly DrawnRow[], id: string, direction: -1 | 1, moving: ReadonlySet<string>): string | null {
  const i = firstRows(drawn).get(id);
  const row = i === undefined ? undefined : drawn[i];
  if (i === undefined || row?.kind !== 'task' || row.timed) return null;
  for (let j = i + direction; j >= 0 && j < drawn.length; j += direction) {
    const r = drawn[j] as DrawnRow;
    if (r.kind === 'heading' || r.timed || r.depth < row.depth) return null;
    if (r.depth === row.depth && !moving.has(r.id)) return r.id;
  }
  return null;
}

/**
 * [CMD-08] `drawnNeighbour` above for every task drawn, in one pass (B-104): the nearest task drawn above each one's first
 * row at its depth that isn't `moving`, with no shallower row and no heading between; null when there is none. A walk
 * back per task went over every moving row before it: Indent on 10,000 of a flat list never ended.
 */
export function drawnAboveAll(drawn: readonly DrawnRow[], moving: ReadonlySet<string>): Map<string, string | null> {
  const above = new Map<string, string | null>();
  const nearest: (string | undefined)[] = []; // by depth: the last task not moving there, since a shallower row or a heading
  for (const r of drawn) {
    if (r.kind === 'heading' || r.timed) {
      if (r.kind === 'task' && !above.has(r.id)) above.set(r.id, null); // [VIEW-20] a section row goes under none
      nearest.length = 0;
      continue;
    }
    nearest.length = Math.min(nearest.length, r.depth + 1); // a row ends the runs of every depth below its own
    if (!above.has(r.id)) above.set(r.id, nearest[r.depth] ?? null);
    if (!moving.has(r.id)) nearest[r.depth] = r.id;
  }
  return above;
}
