// ADR 250 decision 12: a view's list, read as the app shows it, composed once for the app's list and the agent's reads
// (principle 2: the agent calls the app's owners). The held rows and the drawing stay the app's.
import type { Filter } from '@cinnabar/filter';
import type { CoreContext } from './context';
import { displayOutline, type LayoutOptions, type Outline } from './display';
import { goneGroupingText, listGroupingOf } from './grouping';
import type { Schema } from './query';
import { narrowed } from './quick-filter';
import { sortingOf } from './sorting';
import { viewCounts, type ViewCount } from './view-counts';
import { listNeedsRepair, viewProblems, type View } from './views';

/**
 * [VIEW-18] ADR 212 decision 17: the notice over a list shown ungrouped as its grouping alone is gone; none while the
 * grouping reads, or while the view needs repair for more (its list isn't read). The one rule the app's notice and
 * `readViewList` ask.
 */
export const groupingGoneNotice = (schema: Schema, view: View): string | undefined =>
  listNeedsRepair(schema, view) ? undefined : goneGroupingText(view, schema);

/** A view's list: why it can't be read, or its outline with the notice of a grouping gone and the view's count. */
export type ViewList =
  | { kind: 'needsRepair'; reasons: readonly string[] }
  | { kind: 'list'; outline: Outline; groupingGone?: string; count?: ViewCount };

/**
 * [PROP-18] [VIEW-18] [VIEW-11] [UI-59] A view's list as the app shows it: nothing but why when it needs repair for more
 * than its grouping; else its filter, narrowed by a quick filter's (`o.quick`), in its sort, grouped as its grouping
 * reads (ungrouped, with the notice, when the grouping alone is gone). `o.lingering` and `o.context` are the app's
 * screen (tasks still shown where they were, the entry row's parent); `o.counted` adds the view's count as the header
 * shows it (ADR 248), apart from `outline.count`, the tasks shown. `schema` is read at now (`schemaAt`), so a filter
 * that names today or now reads the clock's.
 */
export async function readViewList(
  ctx: CoreContext,
  schema: Schema,
  view: View,
  o: Pick<LayoutOptions, 'lingering' | 'context'> & { quick?: Filter | null; counted?: boolean } = {},
): Promise<ViewList> {
  if (listNeedsRepair(schema, view)) return { kind: 'needsRepair', reasons: viewProblems(schema, view) };
  const grouping = listGroupingOf(view, schema.filter);
  const outline = await displayOutline(ctx, schema, narrowed(view.filter, o.quick ?? null), view.hierarchy_mode, {
    sort: sortingOf(view),
    ...(grouping ? { grouping } : {}),
    ...(o.lingering ? { lingering: o.lingering } : {}),
    ...(o.context ? { context: o.context } : {}),
  }); // grouping never changes it ([FILT-15])
  const gone = groupingGoneNotice(schema, view);
  const count = o.counted ? (await viewCounts(ctx, schema, [view]))[view.id] : undefined;
  return { kind: 'list', outline, ...(gone ? { groupingGone: gone } : {}), ...(count ? { count } : {}) };
}
