// [UI-105] [UI-108] ADR 225: what each morning's summary lists: Today as it will stand that morning, read from the Today
// view's own stored filter, so the summary and the view have one definition; or why Today can't be read.
import type { Row } from '@cinnabar/storage/adapter';
import {
  compileFilter,
  DATE_FIELD_OF_WORD,
  DATE_GROUPS,
  DATE_WORDS,
  quoteIdent,
  type CompileContext,
  type DateWord,
  type Filter,
  type IsoDate,
} from '@cinnabar/filter';
import { instantMs } from './clock';
import type { CoreContext } from './context';
import { builtinViewId } from './ids';
import { localValue } from './local-value';
import { storedTitle, withTasksView, type Schema } from './query';
import { shownDate, type DayTime } from './shown-date';
import { findView, listNeedsRepair } from './views';

/** [UI-106] ADR 225 decision 4: *Morning summary*, kept on this device only, on until turned off there; a device's own, which a join carries. */
export const MORNING_SUMMARY = localValue<boolean>('morningSummary', 'device', (v) =>
  typeof v === 'boolean' ? v : undefined,
);

/** [UI-106] The switch as read: on unless turned off on this device. */
export const morningSummaryOn = (kept: boolean | undefined): boolean => kept ?? true;

/** [UI-105] A task on a morning's Today: its dates as Today reads them (inherited ones too), each on the viewer's day ([DATA-48]). */
export interface TodayTask {
  id: string;
  title: string;
  dates: Partial<Record<DateWord, DayTime>>;
}

/** [UI-105] Why Today can't be read: it needs repair ([PROP-12]), or there is none (deleted, or not yet synced here). */
export type TodayProblem = 'needsRepair' | 'missing';

/** [UI-105] A morning the planner plans for: its day, and its morning time on that day as this device's instant (`plannedMornings`). */
export interface Morning {
  day: IsoDate;
  at: string;
}

/** [UI-105] What the mornings bring: each morning with its Today, or why Today can't be read; `off` while this device's switch is. */
export type Mornings =
  | { kind: 'off' }
  | { kind: 'problem'; problem: TodayProblem }
  | { kind: 'today'; mornings: readonly { morning: Morning; tasks: readonly TodayTask[] }[] };

/** The moment a morning's Today is read at: that day as today, its morning's instant as now, the rest as the schema's. */
const morningContext = (schema: Schema, m: Morning): CompileContext => ({
  ...schema.compile,
  today: m.day,
  now: instantMs(m.at),
});

/** The columns a morning's task is read by: its id, title and dates as Today reads them (`shownDate`'s). */
const COLUMNS = [
  'id',
  'title',
  ...DATE_WORDS.flatMap((k) => {
    const field = DATE_FIELD_OF_WORD[k];
    return [field, ...Object.values(DATE_GROUPS[field])];
  }),
];

const todayTask = (row: Row, timeZone: string): TodayTask => ({
  id: row.id as string,
  title: storedTitle(row.title),
  dates: Object.fromEntries(
    DATE_WORDS.flatMap((k) => {
      const d = shownDate(row, DATE_FIELD_OF_WORD[k], timeZone);
      return d ? [[k, { day: d.day, time: d.time }]] : [];
    }),
  ),
});

/**
 * [UI-108] ADR 225 decision 2 (as built, D181): in one query, the tasks `filter` matches on any of `times`, each with a
 * column per day saying whether it matches that day, as `viewCounts` counts several filters at once: SQL judges every day,
 * raw SQL included, and only a few columns of the matching tasks leave the database (105 ms for the whole plan at 10,000 tasks, against
 * 455 ms judged in JavaScript per day, D181; `tests/perf`).
 */
async function rowsByDay(
  ctx: CoreContext,
  schema: Schema,
  filter: Filter,
  times: readonly CompileContext[],
): Promise<Row[]> {
  const compiled = times.map((t) => compileFilter(filter, t));
  const flags = compiled.map((c, i) => `((${c.sql}) IS TRUE) AS d${i}`).join(', '); // review F1 of ea1e4c4: raw SQL's value is any number, as WHERE reads it
  return ctx.storage.query({
    sql: `${withTasksView(ctx, schema)} SELECT * FROM (SELECT ${COLUMNS.map(quoteIdent).join(', ')}, ${flags} FROM tasks_v)
 WHERE ${compiled.map((_, i) => `d${i}`).join(' OR ')}`,
    params: compiled.flatMap((c) => c.params),
  });
}

/**
 * [UI-105] Today's tasks on each of `mornings`, each with its day as today and its instant as now, read from the
 * Today view's own filter as the tasks stand; or why it can't be read (checked before its query, §3).
 */
export async function todayMornings(ctx: CoreContext, schema: Schema, mornings: readonly Morning[]): Promise<Mornings> {
  const today = await findView(ctx, builtinViewId(ctx, 'today'));
  if (!today) return { kind: 'problem', problem: 'missing' };
  if (listNeedsRepair(schema, today)) return { kind: 'problem', problem: 'needsRepair' }; // [VIEW-18] a grouping gone alone still lists
  const zone = ctx.clock.timeZone;
  const rows = await rowsByDay(
    ctx,
    schema,
    today.filter,
    mornings.map((m) => morningContext(schema, m)),
  );
  const tasks = rows.map((r) => ({ row: r, task: todayTask(r, zone) })); // each task's dates read once, for every day
  return {
    kind: 'today',
    mornings: mornings.map((morning, i) => ({
      morning,
      tasks: tasks.filter((x) => x.row[`d${i}`] === 1).map((x) => x.task),
    })),
  };
}
