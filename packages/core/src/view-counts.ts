// How many tasks each view matches, split by Someday: the header's count and the sidebar's ([UI-04], [VIEW-21],
// [PROP-18], ADR 248).
import { compileFilter, type Filter } from '@cinnabar/filter';
import type { Row } from '@cinnabar/storage/adapter';
import type { CoreContext } from './context';
import { plural } from './plural';
import { withTasksView, type Schema } from './query';
import { builtinSeedOf, fixedFilter, listNeedsRepair, SOMEDAY_FILTER, type CountChoice, type View } from './views';

/**
 * [UI-04] ADR 248 decision 1: a filter's matches, split in two: `someday`, those open and in Someday (own or inherited,
 * as every filter reads it: what the Someday view lists), and `rest`, the others, done tasks among them.
 */
export interface ViewCount {
  rest: number;
  someday: number;
}

/**
 * [VIEW-21] ADR 248 decision 7: what the sidebar counts for a view that has chosen nothing: a built-in view by its seed
 * (Inbox and Today without Someday, the others none), one a later version added none; every view a person makes, one
 * not made yet (`undefined`) too, without Someday.
 */
export const countByDefault = (ctx: CoreContext, view: Pick<View, 'id' | 'is_builtin'> | undefined): CountChoice =>
  view?.is_builtin ? (builtinSeedOf(ctx, view.id)?.count ?? 'off') : 'excluding'; // none: a view not made yet, a person's

/**
 * [VIEW-21] ADR 248 decision 8: what the sidebar counts for a view: its own choice (`layout_opts.count`: `false` none,
 * `true` all it matches, as "on" counted before, `'excluding'` without Someday; any other value is no choice), else
 * `byDefault`.
 */
export const countChoice = (layoutOpts: Readonly<Record<string, unknown>>, byDefault: CountChoice): CountChoice =>
  layoutOpts.count === false
    ? 'off'
    : layoutOpts.count === true
      ? 'including'
      : layoutOpts.count === 'excluding'
        ? 'excluding'
        : byDefault;

/** [VIEW-21] ADR 248 decision 8: what a choice is stored as in `layout_opts.count`, the one form `countChoice` reads back. */
export const storedCount = (choice: CountChoice): boolean | 'excluding' =>
  choice === 'off' ? false : choice === 'including' ? true : 'excluding';

/** [VIEW-22] ADR 262 decision 7: what a parent task's chip shows in a view: how many tasks below it are open, or its progress. */
export type BelowChoice = 'open' | 'progress';

/**
 * [VIEW-22] ADR 262 decision 7: what a parent's chip shows in a view: its own choice (`layout_opts.below`), else the open
 * count, every view's default; any stored value but `'progress'` reads as the open count.
 */
export const belowChoice = (layoutOpts: Readonly<Record<string, unknown>>): BelowChoice =>
  layoutOpts.below === 'progress' ? 'progress' : 'open';

/** [VIEW-22] What a choice is stored as in `layout_opts.below`, the one form `belowChoice` reads back. */
export const storedBelow = (choice: BelowChoice): BelowChoice => choice;

/**
 * ADR 250 decision 11: the keys a view's `layout_opts` may hold: those this version reads (`count`, `below`) and those older
 * versions wrote that nothing reads now (`completed_children`; a board's `column_prop` and a calendar's `date_field`, which
 * core could store until those layouts went). Another is a newer version's.
 */
const LAYOUT_OPTS_KEYS = ['count', 'below', 'completed_children', 'column_prop', 'date_field'] as const;

/** Every choice of what the sidebar counts, once: the type holds it to `CountChoice`, so a choice added there is added here. */
const COUNT_CHOICES = Object.keys({ off: true, excluding: true, including: true } satisfies Record<CountChoice, true>);

/** Every choice of what a parent's chip shows, once, held to `BelowChoice` as `COUNT_CHOICES` is. */
const BELOW_CHOICES = Object.keys({ open: true, progress: true } satisfies Record<BelowChoice, true>);

/**
 * ADR 250 decision 11: whether stored layout options are wholly of forms this version reads, `count` as `storedCount`
 * writes it and `below` as `storedBelow` does.
 */
export const knownLayoutOpts = (stored: unknown): boolean =>
  typeof stored === 'object' &&
  stored !== null &&
  !Array.isArray(stored) &&
  Object.keys(stored).every((k) => (LAYOUT_OPTS_KEYS as readonly string[]).includes(k)) &&
  [undefined, ...COUNT_CHOICES.map((c) => storedCount(c as CountChoice))].includes(
    (stored as { count?: unknown }).count as boolean,
  ) &&
  [undefined, ...BELOW_CHOICES.map((c) => storedBelow(c as BelowChoice))].includes(
    (stored as { below?: unknown }).below as BelowChoice,
  );

/** [UI-04] ADR 248: all a count's tasks, those in Someday and the rest. */
export const countTotal = (c: ViewCount): number => c.rest + c.someday;

/** [VIEW-21] ADR 248 decision 6: the badge's one number for a choice and a view's count; none when off or uncounted. */
export const badgeNumber = (choice: CountChoice, count: ViewCount | undefined): number | undefined =>
  count === undefined || choice === 'off' ? undefined : choice === 'excluding' ? count.rest : countTotal(count);

/** [UI-04] ADR 248: what the Someday view lists, the one split every count uses. */
const IN_SOMEDAY: Filter = fixedFilter(SOMEDAY_FILTER);

/** The two rows of a count's query: the tasks in Someday and the rest (a row is missing when it would hold no task). */
interface CountRows {
  someday: Row | undefined;
  rest: Row | undefined;
}

/**
 * [UI-04] ADR 248: how many tasks each filter matches, split by Someday, in one query: one row for the tasks in
 * Someday and one for the rest, each filter summed once per task.
 */
async function countRows(ctx: CoreContext, schema: Schema, filters: readonly Filter[]): Promise<CountRows> {
  const split = compileFilter(IN_SOMEDAY, schema.compile);
  const parts = filters.map((f) => compileFilter(f, schema.compile));
  const rows = await ctx.storage.query<Row>({
    sql: `${withTasksView(ctx, schema)} SELECT coalesce(${split.sql}, 0) AS k, ${parts.map((p, i) => `coalesce(sum(${p.sql}), 0) AS c${i}`).join(', ')} FROM tasks_v GROUP BY 1`,
    params: [...split.params, ...parts.flatMap((p) => p.params)], // in the order the statement names them
  });
  return { someday: rows.find((r) => Number(r.k) !== 0), rest: rows.find((r) => Number(r.k) === 0) };
}

/** The `i`th filter's count from its query's rows: 0 where a row is missing (no task on that side). */
const countAt = (rows: CountRows, i: number): ViewCount => ({
  rest: Number(rows.rest?.[`c${i}`] ?? 0),
  someday: Number(rows.someday?.[`c${i}`] ?? 0),
});

/**
 * [UI-04] [UI-21] ADR 248: each item's count by its filter, in one query. The one way to count a filter's matches: the
 * views' counts and the view editor's preview both ask it (`filterCount`).
 */
async function filterCounts<T>(
  ctx: CoreContext,
  schema: Schema,
  items: readonly T[],
  filterOf: (item: T) => Filter,
): Promise<(readonly [T, ViewCount])[]> {
  if (!items.length) return [];
  const rows = await countRows(ctx, schema, items.map(filterOf));
  return items.map((item, i) => [item, countAt(rows, i)] as const);
}

/** [UI-21] ADR 248: one filter's count: the view editor's preview of its draft. */
export const filterCount = async (ctx: CoreContext, schema: Schema, filter: Filter): Promise<ViewCount> =>
  countAt(await countRows(ctx, schema, [filter]), 0);

/**
 * Counts the tasks each view matches. A view whose list can't be read has no count ([PROP-18]): it is left out,
 * checked rather than caught (ADR 052). One that needs repair only for a grouping gone still lists its tasks, so it is
 * counted for its header, though the sidebar shows no count for it (ADR 248 decision 4).
 */
export async function viewCounts(
  ctx: CoreContext,
  schema: Schema,
  views: readonly View[],
): Promise<Record<string, ViewCount>> {
  const counted = views.filter((v) => !listNeedsRepair(schema, v));
  const counts = await filterCounts(ctx, schema, counted, (v) => v.filter);
  return Object.fromEntries(counts.map(([v, c]) => [v.id, c]));
}

/** [UI-04] What joins the header's date line's parts: the date, the count's parts, "N selected". */
export const HEADER_SEPARATOR = ' · ';

/** [UI-04] [UI-49] The header's date line in its parts: the date, the count's parts, and "N selected" when it shows. */
export interface HeaderLine {
  readonly date: string;
  readonly count: readonly string[];
  /** [UI-49] "3 selected": a button that opens the pane, where the line draws it. */
  readonly selected?: string;
}

/**
 * [UI-04] [UI-49] The header's date line: the date, the count's parts, and from two tasks selected, "N selected" (none in
 * the selection mode, whose bar says it, [UI-85]).
 */
export function headerLine(date: string, count: readonly string[], selected = 0, selecting = false): HeaderLine {
  return selected > 1 && !selecting ? { date, count, selected: `${selected} selected` } : { date, count };
}

/** [UI-04] The header's date line as one text, its tooltip where the line is cut (ADR 249). */
export const headerLineText = (l: HeaderLine): string =>
  [l.date, ...l.count, ...(l.selected === undefined ? [] : [l.selected])].join(HEADER_SEPARATOR);

/**
 * [UI-04] ADR 248 decision 2: the header's count, in parts the line joins with " · " and never breaks inside: "1 task",
 * "8 in Someday"; a part that is zero is left out, and with both zero, "0 tasks".
 */
export function viewCountParts(c: ViewCount): string[] {
  const parts = [
    ...(c.rest > 0 ? [plural(c.rest, 'task', 'tasks')] : []),
    ...(c.someday > 0 ? [`${c.someday} in Someday`] : []),
  ];
  return parts.length ? parts : [plural(0, 'task', 'tasks')];
}

/** [UI-21] ADR 248: the count as one line, "1 task · 8 in Someday" (the view editor's preview). */
export const viewCountText = (c: ViewCount): string => viewCountParts(c).join(HEADER_SEPARATOR);

/** [UI-59] ADR 248 decision 3: while the quick filter narrows the view, the list on screen against all it matches: "3 of 9 shown". */
export const shownCountText = (shown: number, of: ViewCount): string => `${shown} of ${countTotal(of)} shown`;
