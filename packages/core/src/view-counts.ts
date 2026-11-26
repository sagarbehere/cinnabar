// How many tasks each view matches: the sidebar's counts ([UI-04], [PROP-18]).
import { compileFilter } from '@cinnabar/filter';
import type { CoreContext } from './context';
import { plural } from './plural';
import { withTasksView, type Schema } from './query';
import { viewNeedsRepair, type View } from './views';

/**
 * Counts the tasks each view matches, in one query. A view that needs repair has no count
 * ([PROP-18]): it is left out, checked rather than caught (ADR 052).
 */
export async function viewCounts(
  ctx: CoreContext,
  schema: Schema,
  views: readonly View[],
): Promise<Record<string, number>> {
  const counted = views
    .filter((v) => !viewNeedsRepair(schema, v))
    .map((v) => ({ v, part: compileFilter(v.filter, schema.compile) }));
  if (!counted.length) return {};
  const [row] = await ctx.storage.query({
    sql: `${withTasksView(ctx, schema)} SELECT ${counted.map((c, i) => `coalesce(sum(${c.part.sql}), 0) AS c${i}`).join(', ')} FROM tasks_v`,
    params: counted.flatMap((c) => c.part.params),
  });
  return Object.fromEntries(counted.map((c, i) => [c.v.id, Number(row?.[`c${i}`] ?? 0)]));
}

/** [UI-49] How many tasks are selected, on the header's date line: "3 selected". */
export const selectedCountText = (selected: number): string => `${selected} selected`;

/** [UI-04] How many tasks the open view matches, "12 tasks", or "3 of 12 tasks" while the quick filter narrows it ([UI-59]). */
export function taskCountText(shown: number, of?: number): string {
  return of === undefined ? plural(shown, 'task', 'tasks') : `${shown} of ${plural(of, 'task', 'tasks')}`;
}
