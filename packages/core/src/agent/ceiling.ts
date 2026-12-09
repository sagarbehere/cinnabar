// ADR 250 decision 8 and Amendments 2 (point 3) and 3: a token's task ceiling per rolling hour ([AGENT-30]). A step counts
// the tasks it changed, one when it writes but changes no task; the count is kept in `_agent_done`, apart from the step itself, so taking a step back (which removes
// it from the undo list) gives no count back, and a restart keeps it. The runner checks it before the step commits.
import type { LocalMutation, SqlValue } from '@cinnabar/storage/adapter';
import type { CoreContext } from '../context';
import { plural } from '../plural';
import { findProperty, readOptions, type Schema } from '../query';
import { storedValues } from '../stored-values';
import type { RowChange } from '../tx';
import { taskOf } from '../undo-rows';
import { HOUR_MS } from '../clock';
import { keptAge } from './kept';

/** [AGENT-30] A token's ceiling unless the person sets another: tasks changed in a rolling hour. */
export const DEFAULT_CEILING = 100;

/**
 * [AGENT-28] [AGENT-31] A count as the person types it on the command line (a ceiling, how many steps to undo): a whole
 * number of 1 or more in digits, spaces around it allowed; else null ("0x2", "1e1", "2.0" and "0" are none).
 */
export function typedCount(text: string): number | null {
  const trimmed = text.trim();
  return /^[1-9]\d*$/.test(trimmed) && Number.isSafeInteger(Number(trimmed)) ? Number(trimmed) : null;
}

/** [AGENT-31] A ceiling as typed: its number, or why it can't be one. */
export const typedCeiling = (text: string): number | { problem: string } =>
  typedCount(text) ?? { problem: CEILING_TEXT };

/** [AGENT-31] What a ceiling must be. */
const CEILING_TEXT = 'A ceiling is a whole number of tasks, 1 or more.';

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

/** [AGENT-30] What a step counts toward its token's ceiling, and whether it changed no task (its words say so). */
export interface StepCount {
  count: number;
  noTask: boolean;
}

/**
 * [AGENT-30] What a step counts: the tasks it changed, each once: every task a row of the step names (its own row, its
 * tags', values' and options' rows: done copies, re-keyed siblings, every task a tag rename wrote, in the Trash too), and
 * the tasks that carry an option whose label or place the step changed, which no task row shows; one when it writes but
 * changes no task (ADR 250 Amendment 3: a view, a property); none when it writes nothing. Read before the step's rows are
 * written (`commitWith`), so the carriers are those it changed.
 */
export async function stepCount(
  ctx: CoreContext,
  schema: Schema,
  set: { readonly rows: readonly RowChange[] },
): Promise<StepCount> {
  const tasks = new Set(set.rows.flatMap((r) => taskOf(r) ?? []));
  for (const r of set.rows)
    if (r.table === 'property_def' && 'options' in r.after)
      for (const t of await carriers(ctx, schema, r, movedOptions(r.original.options, r.after.options))) tasks.add(t);
  return tasks.size ? { count: tasks.size, noTask: false } : { count: set.rows.length ? 1 : 0, noTask: true };
}

/** A `_agent_done` row's count as read: a whole number of tasks, else none (another version's form, damaged). */
const tasksOf = (v: SqlValue): number => (typeof v === 'number' && Number.isInteger(v) && v > 0 ? v : 0);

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

/**
 * [AGENT-30] [AGENT-26] A committed write call's row: the tasks it counted toward `token`'s ceiling, now, and, when the
 * call gave a `request_id`, that id and its answer for a retry (`answerText`, `retry.ts`; null until the runner writes it,
 * just after the commit). `token` is the token's random id, never its
 * name. The id is random: a lookup by request scans a token's day of rows (a few thousand), so an id derived from the request
 * would buy nothing, and would have to step around its own stale row, deleted in the commit that writes it again.
 */
export const doneRow = (
  ctx: CoreContext,
  token: string,
  tasks: number,
  answer?: { requestId: string; text: string | null },
): Extract<LocalMutation, { type: 'upsert' }> => ({
  type: 'upsert',
  table: '_agent_done',
  id: ctx.ids(),
  values: { token, at: ctx.clock.now(), tasks, request_id: answer?.requestId ?? null, answer: answer?.text ?? null },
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

/** [AGENT-30] A step past the ceiling: how many tasks it would count and how many the token has left this hour. */
export interface CeilingRefusal {
  wouldChange: number;
  remaining: number;
  /** It changes no task, counting as one: its words say so. */
  noTask?: true | undefined;
  /** The step's label, when the step was made: what the person's question names. */
  label?: string | undefined;
}

/**
 * [AGENT-30] Whether a step counting `step` takes a token that counted `used` this hour past `ceiling`; not when the person
 * allowed this one call for as many tasks as they were asked about or fewer (`allowed`), whose step still counts, nor when
 * it counts nothing (it writes nothing).
 */
export function ceilingRefusal(o: {
  used: number;
  step: number;
  /** It changes no task, counting as one. */
  noTask?: boolean | undefined;
  ceiling: number;
  /** [AGENT-30] The tasks the person allowed this call to change, as asked: a step changing more is asked about again. */
  allowed?: number | undefined;
}): CeilingRefusal | null {
  if ((o.allowed !== undefined && o.step <= o.allowed) || o.step === 0 || o.used + o.step <= o.ceiling) return null;
  return { wouldChange: o.step, remaining: Math.max(0, o.ceiling - o.used), ...(o.noTask ? { noTask: true } : {}) };
}

/** [AGENT-30] A ceiling's refusal in words: what the step would change and what the token has left this hour. */
export const ceilingText = (r: CeilingRefusal, ceiling: number): string =>
  `${r.noTask ? 'This changes no task but counts as one' : `This would change ${plural(r.wouldChange, 'task', 'tasks')}`}; this token can change ${r.remaining} more this hour (its ceiling is ${ceiling}).`;

/** [AGENT-30] The question to the person past a token's ceiling (ADR 250 decision 8): its numbers, and one call allowed. */
export const ceilingQuestion = (name: string, r: CeilingRefusal, ceiling: number): string =>
  `${name} wants to ${r.noTask ? 'make a change that counts as one task' : `change ${plural(r.wouldChange, 'task', 'tasks')}`}${r.label ? ` (${r.label})` : ''}; its ceiling is ${ceiling} an hour, and ${r.remaining} ${r.remaining === 1 ? 'is' : 'are'} left. Allow this once?`;

/** [AGENT-30] What the question's one field says. */
export const ALLOW_FIELD_TEXT = 'Allow this one call';

/** [AGENT-30] Past the ceiling with a client that can't ask the person: how the person raises it instead. */
export const ceilingRaiseText = (name: string): string =>
  `This client can’t ask the person to allow it. The person can raise this token’s ceiling on the agent’s machine: cinnabar-agent token set ${name} --ceiling <n>.`;

/** [AGENT-30] The person said no (or closed the question): nothing written, and not asked again for this call. */
export const NOT_ALLOWED_TEXT = 'The person didn’t allow this call, so nothing was written.';

/** [AGENT-30] An answer that doesn't belong to this call (altered, another call's or token's, used already, or too old). */
export const ANSWER_NOT_THIS_CALL_TEXT =
  'That answer doesn’t belong to this call, or has been used or has expired: call again to be asked afresh.';
