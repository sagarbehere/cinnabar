// [UI-42] Where tasks that left a view went: the first other view, in sidebar order, each matches.
import { formatDayDate } from '@cinnabar/filter';
import type { Clock } from './clock';
import type { CoreContext } from './context';
import { decodedTasksOf, type Schema } from './query';
import { matchingIds } from './into-view';
import { listNeedsRepair, viewNeedsRepair, type View } from './views';

export type Destination =
  | { kind: 'view'; view: View; doDate: string | null }
  /** [UI-59] Still in the view it left, only narrowed away by the quick filter. */
  | { kind: 'quick' }
  | { kind: 'none' };

export interface DestinationQuery {
  /** The views to look in, in sidebar order. */
  views: readonly View[];
  /** The view the tasks left; it is never their destination. */
  from: View | undefined;
  /** [UI-59] Whether the quick filter narrows `from`. */
  narrowed: boolean;
}

/** [UI-42] Each task's destination; a view that needs repair is skipped ([PROP-18]). */
export async function destinationsOf(
  ctx: CoreContext,
  schema: Schema,
  ids: readonly string[],
  q: DestinationQuery,
): Promise<Map<string, Destination>> {
  const out = new Map<string, Destination>();
  let left = [...ids];
  if (q.from && q.narrowed && !listNeedsRepair(schema, q.from)) {
    // [VIEW-18] a grouping gone alone still lists them
    for (const id of await matchingIds(ctx, schema, q.from.filter, left)) out.set(id, { kind: 'quick' });
    left = left.filter((id) => !out.has(id));
  }
  const doDates = new Map((await decodedTasksOf(ctx, schema, left)).map((r) => [r.id, r.do_date])); // no order or open count needed (review F2 of d5b44a0)
  for (const view of q.views) {
    if (!left.length) break;
    if (view.id === q.from?.id || viewNeedsRepair(schema, view)) continue;
    const matching = await matchingIds(ctx, schema, view.filter, left);
    for (const id of matching) out.set(id, { kind: 'view', view, doDate: doDates.get(id) ?? null });
    left = left.filter((id) => !matching.has(id));
  }
  for (const id of left) out.set(id, { kind: 'none' });
  return out;
}

/**
 * [UI-42] A destination as a lingering row shows it after "→": the view, with the do date when the
 * task has one ("Upcoming · Tue 29 Sep"), "hidden by the quick filter" ([UI-59]) or "no view".
 * The date as of the clock's today.
 */
export function destinationText(d: Destination, clock: Pick<Clock, 'today'>): string {
  return d.kind === 'view' && d.doDate
    ? `${d.view.name} · ${formatDayDate(d.doDate, clock.today())}`
    : destinationName(d);
}

/** [UI-42] [CMD-20] A destination without its date: the view's name, "hidden by the quick filter" or "no view". */
export function destinationName(d: Destination): string {
  if (d.kind === 'quick') return 'hidden by the quick filter';
  if (d.kind === 'none') return 'no view';
  return d.view.name;
}

/** [UI-42] The toast when a new task's countdown ends, from its `destinationText`: "Added to Upcoming · Tue 29 Sep". */
export const addedToText = (destination: string): string => `Added to ${destination}`;
