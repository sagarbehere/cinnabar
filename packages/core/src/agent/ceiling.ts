// ADR 250 decision 8 and Amendment 2 point 3: a token's task ceiling per rolling hour ([AGENT-30]). A step counts the
// tasks it changed; the count is kept in `_agent_done`, apart from the step itself, so taking a step back (which removes
// it from the undo list) gives no count back, and a restart keeps it. The runner (4i) checks it before the step commits.
import type { LocalMutation, SqlValue } from '@cinnabar/storage/adapter';
import { isInstant, msBetween } from '../clock';
import type { CoreContext } from '../context';
import { findProperty, readOptions, type Schema } from '../query';
import { storedValues } from '../stored-values';
import type { RowChange } from '../tx';
import { taskOf } from '../undo-rows';

/** [AGENT-30] A token's ceiling unless the person sets another: tasks changed in a rolling hour. */
export const DEFAULT_CEILING = 100;

const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;

/** The option ids of a stored `options` column whose label or place differ between two of its forms (a relabel or a reorder). */
function movedOptions(was: unknown, now: unknown): string[] {
  const before = typeof was === 'string' ? readOptions(was) : null;
  const after = typeof now === 'string' ? readOptions(now) : null;
  if (!before || !after || 'problem' in before || 'problem' in after) return []; // unreadable options change no carrier's value as read
  const at = new Map(before.value.map((o, i) => [o.id, { label: o.label, i }]));
  return after.value.flatMap((o, i) => {
    const old = at.get(o.id);
    return old && (old.label !== o.label || old.i !== i) ? [o.id] : []; // an option added has no carriers yet
  });
}

/** [AGENT-30] The tasks that carry any of `options` of property `row` (a select's value, a multi-select's), the Trash's too. */
async function carriers(
  ctx: CoreContext,
  schema: Schema,
  row: RowChange,
  options: readonly string[],
): Promise<string[]> {
  const p = findProperty(schema, row.id, { flagged: true, hidden: true });
  if (!p || !options.length) return [];
  const wanted = new Set(options);
  return (await storedValues(ctx, p)).flatMap(({ task, value }) =>
    (Array.isArray(value) ? value : [value]).some((v) => wanted.has(v as string)) ? [task] : [],
  );
}

/**
 * [AGENT-30] The tasks a step changed, each once: every task a row of the step names (its own row, its tags', values' and
 * options' rows: done copies, re-keyed siblings, every task a tag rename wrote, in the Trash too), and the tasks that carry
 * an option whose label or place the step changed, which no task row shows. Read before the step's rows are written
 * (`commitWith`), so the carriers are those it changed.
 */
export async function stepTaskCount(
  ctx: CoreContext,
  schema: Schema,
  set: { readonly rows: readonly RowChange[] },
): Promise<number> {
  const tasks = new Set(set.rows.flatMap((r) => taskOf(r) ?? []));
  for (const r of set.rows)
    if (r.table === 'property_def' && 'options' in r.after)
      for (const t of await carriers(ctx, schema, r, movedOptions(r.original.options, r.after.options))) tasks.add(t);
  return tasks.size;
}

/** A `_agent_done` row's count as read: a whole number of tasks, else none (another version's form, damaged). */
const tasksOf = (v: SqlValue): number => (typeof v === 'number' && Number.isInteger(v) && v > 0 ? v : 0);

/**
 * [AGENT-30] A `_agent_done` row's age at `now` (negative ahead of the clock), or null when it is past keeping: its time
 * can't be read, it is older than a day, or it is more than a day ahead of the clock (written while the clock was far
 * ahead, then set right: kept, it would hold the ceiling for as long as the clock had been wrong).
 */
function keptAge(at: SqlValue, now: string): number | null {
  if (!isInstant(at)) return null;
  const age = msBetween(at, now);
  return Math.abs(age) > DAY_MS ? null : age;
}

/**
 * [AGENT-30] The tasks a token's steps changed in the rolling hour before `ctx.clock.now()`: its `_agent_done` rows dated
 * after then, a row dated ahead of the clock too, up to a day (a clock set back doesn't free the ceiling). A stale row
 * (`keptAge`) counts for nothing and is pruned (`staleDoneRows`).
 */
export async function ceilingUsed(ctx: CoreContext, token: string): Promise<number> {
  const now = ctx.clock.now();
  const rows = await ctx.storage.query<{ at: SqlValue; tasks: SqlValue }>({
    sql: `SELECT at, tasks FROM _agent_done WHERE token = ?`,
    params: [token],
  });
  return rows.reduce((n, r) => {
    const age = keptAge(r.at, now);
    return n + (age !== null && age < HOUR_MS ? tasksOf(r.tasks) : 0); // ahead of the clock: negative, counted
  }, 0);
}

/** [AGENT-30] A committed step's row: the tasks it counted toward `token`'s ceiling, now (its answer joins it in 4h-2). */
export const doneRow = (ctx: CoreContext, token: string, tasks: number): LocalMutation => ({
  type: 'upsert',
  table: '_agent_done',
  id: ctx.ids(),
  values: { token, at: ctx.clock.now(), tasks },
});

/** [AGENT-30] Every token's `_agent_done` rows past keeping (`keptAge`): deleted with the next step. */
export async function staleDoneRows(ctx: CoreContext): Promise<LocalMutation[]> {
  const now = ctx.clock.now();
  const rows = await ctx.storage.query<{ id: string; at: SqlValue }>({
    sql: 'SELECT id, at FROM _agent_done',
    params: [],
  });
  return rows
    .filter((r) => keptAge(r.at, now) === null)
    .map((r) => ({ type: 'delete', table: '_agent_done', id: r.id }));
}

/** [AGENT-30] A step past the ceiling: how many tasks it would change and how many the token has left this hour. */
export interface CeilingRefusal {
  wouldChange: number;
  remaining: number;
}

/**
 * [AGENT-30] Whether a step changing `step` tasks takes a token that changed `used` this hour past `ceiling`; not when the
 * person allowed this one call (`allowedOnce`), whose step still counts.
 */
export function ceilingRefusal(o: {
  used: number;
  step: number;
  ceiling: number;
  allowedOnce: boolean;
}): CeilingRefusal | null {
  if (o.allowedOnce || o.used + o.step <= o.ceiling) return null;
  return { wouldChange: o.step, remaining: Math.max(0, o.ceiling - o.used) };
}
