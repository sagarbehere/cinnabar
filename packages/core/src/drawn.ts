// The list as drawn, for the moves that follow it (ADR 166, Q79): several tasks move in the order the list draws
// them, indent goes under the task drawn above, and a move among siblings passes the one drawn next to it. The
// app's rows (`ListRow`) are these as they are.

/** A row of the list as drawn: a heading, which starts a group, or a task at its depth. */
export type DrawnRow = { readonly kind: 'heading' } | { readonly kind: 'task'; readonly id: string; readonly depth: number };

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
 * shallower row and no heading between (a heading starts a group); null when there is none. Above is where indent puts
 * a task; either is the neighbour a move among siblings passes.
 */
export function drawnNeighbour(drawn: readonly DrawnRow[], id: string, direction: -1 | 1, moving: ReadonlySet<string>): string | null {
  const i = firstRows(drawn).get(id);
  const row = i === undefined ? undefined : drawn[i];
  if (i === undefined || row?.kind !== 'task') return null;
  for (let j = i + direction; j >= 0 && j < drawn.length; j += direction) {
    const r = drawn[j] as DrawnRow;
    if (r.kind === 'heading' || r.depth < row.depth) return null;
    if (r.depth === row.depth && !moving.has(r.id)) return r.id;
  }
  return null;
}
