// ADR 250 decision 8 and Amendments 2 (point 3), 3 and 4: a token's ceiling per rolling hour, in tasks ([AGENT-30]) and in
// the bytes its steps add ([AGENT-45]). A step counts the tasks it changed, one when it writes but changes no task, and the
// bytes its changes and their undo take; the count is kept in `_agent_done`, apart from the step itself, so taking a step
// back (which removes it from the undo list) gives no count back, and a restart keeps it. The runner checks it before the
// step commits.
import type { LocalMutation, MutationOp, SqlValue } from '@cinnabar/storage/adapter';
import type { CoreContext } from '../context';
import { grouped, plural } from '../plural';
import { findProperty, readOptions, type Schema } from '../query';
import { storedValues } from '../stored-values';
import type { RowChange } from '../tx';
import { taskOf, undoOp } from '../undo-rows';
import { HOUR_MS } from '../clock';
import { keptAge } from './kept';

/** [AGENT-30] A token's ceiling unless the person sets another: tasks changed in a rolling hour. */
export const DEFAULT_CEILING = 100;

/** [AGENT-45] The bytes a token's steps may add in a rolling hour for each task of its ceiling. */
const BYTES_PER_TASK = 10_000;

/** [AGENT-45] A token's byte limit an hour: `BYTES_PER_TASK` for each task of its ceiling, held within the safe integers. */
export const byteLimit = (ceiling: number): number => Math.min(Number.MAX_SAFE_INTEGER, ceiling * BYTES_PER_TASK);

/** [AGENT-30] [AGENT-45] What steps count toward a token's ceiling: tasks, and the bytes they add. */
export interface Counted {
  tasks: number;
  bytes: number;
}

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

/**
 * [AGENT-45] The bytes a step adds: its synced changes as sync encodes them, and the writes its undo would make
 * (`undoOp`, as `revert` makes them), which `undo`, uncounted, may write later. Storage measures ([SYNC-02]).
 */
export function stepBytes(
  ctx: CoreContext,
  set: { readonly forward: readonly MutationOp[]; readonly rows: readonly RowChange[] },
): number {
  const at = ctx.clock.now(); // an undo's time takes as many bytes as any
  return ctx.storage.syncBytes(set.forward) + ctx.storage.syncBytes(set.rows.map((r) => undoOp(ctx, r, at)));
}

/** A `_agent_done` row's count as read: a whole number, else none (an older row without it, another version's form, damaged). */
const countOf = (v: SqlValue): number => (typeof v === 'number' && Number.isInteger(v) && v > 0 ? v : 0);

/**
 * [AGENT-30] [AGENT-45] The tasks a token's steps changed and the bytes they added in the rolling hour before
 * `ctx.clock.now()`: its `_agent_done` rows dated after then, a row dated ahead of the clock too, up to a day (a clock set
 * back doesn't free the ceiling). A stale row (`keptAge`) counts for nothing and is pruned (`staleDoneRows`).
 */
export async function ceilingUsed(ctx: CoreContext, token: string): Promise<Counted> {
  const now = ctx.clock.now();
  const rows = await ctx.storage.query<{ at: SqlValue; tasks: SqlValue; bytes: SqlValue }>({
    sql: `SELECT at, tasks, bytes FROM _agent_done WHERE token = ?`,
    params: [token],
  });
  const used: Counted = { tasks: 0, bytes: 0 };
  for (const r of rows) {
    const age = keptAge(r.at, now);
    if (age === null || age >= HOUR_MS) continue; // ahead of the clock: negative, counted
    used.tasks += countOf(r.tasks);
    used.bytes += countOf(r.bytes);
  }
  return used;
}

/**
 * [AGENT-30] [AGENT-26] [AGENT-45] A committed write call's row: the tasks and bytes it counted toward `token`'s ceiling, now, and, when the
 * call gave a `request_id`, that id and its answer for a retry (`answerText`, `retry.ts`; null until the runner writes it,
 * just after the commit). `token` is the token's random id, never its
 * name. The id is random: a lookup by request scans a token's day of rows (a few thousand), so an id derived from the request
 * would buy nothing, and would have to step around its own stale row, deleted in the commit that writes it again.
 */
export const doneRow = (
  ctx: CoreContext,
  token: string,
  counted: Counted,
  answer?: { requestId: string; text: string | null },
): Extract<LocalMutation, { type: 'upsert' }> => ({
  type: 'upsert',
  table: '_agent_done',
  id: ctx.ids(),
  values: {
    token,
    at: ctx.clock.now(),
    tasks: counted.tasks,
    bytes: counted.bytes,
    request_id: answer?.requestId ?? null,
    answer: answer?.text ?? null,
  },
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

/** [AGENT-30] [AGENT-45] What a token has left of a bound it would pass this hour. */
interface Passed {
  remaining: number;
}

/** [AGENT-30] [AGENT-45] A step past a token's ceiling: what it counts (what a yes allows) and each bound it passes. */
export interface CeilingRefusal {
  step: Counted;
  tasks?: Passed | undefined;
  bytes?: Passed | undefined;
  /** It changes no task, counting as one: its words say so. */
  noTask?: true | undefined;
  /** The step's label, when the step was made: what the person's question names. */
  label?: string | undefined;
}

/**
 * [AGENT-30] [AGENT-45] Whether a step counting `step` takes a token that counted `used` this hour past its ceiling or
 * its byte limit, each judged on its own: a bound isn't passed when the person allowed this one call for at least what
 * the step counts of it (`allowed`, as they were asked), whose step still counts. A step that writes nothing (no task
 * counted) passes nothing.
 */
export function ceilingRefusal(o: {
  used: Counted;
  step: Counted;
  /** It changes no task, counting as one. */
  noTask?: boolean | undefined;
  ceiling: number;
  /** What the person allowed this call, as asked: a step counting more of either is asked about again. */
  allowed?: Counted | undefined;
}): CeilingRefusal | null {
  if (o.step.tasks === 0) return null;
  const passed = (bound: keyof Counted, limit: number): Passed | undefined =>
    (o.allowed && o.step[bound] <= o.allowed[bound]) || o.used[bound] + o.step[bound] <= limit
      ? undefined
      : { remaining: Math.max(0, limit - o.used[bound]) };
  const tasks = passed('tasks', o.ceiling);
  const bytes = passed('bytes', byteLimit(o.ceiling));
  if (!tasks && !bytes) return null;
  return { step: o.step, tasks, bytes, ...(o.noTask ? { noTask: true } : {}) };
}

/** [AGENT-45] Bytes as the words say them: "500,000". */
const bytesText = (n: number): string => grouped(n);

/** [AGENT-45] The byte limit's rule in words, for a client: "10,000 bytes for each task". */
export const BYTES_PER_TASK_TEXT = `${bytesText(BYTES_PER_TASK)} bytes for each task`;

/** [AGENT-45] A token's byte limit in words: "its byte limit is 1,000,000". */
const byteLimitText = (ceiling: number): string => `its byte limit is ${bytesText(byteLimit(ceiling))}`;

/** [AGENT-30] [AGENT-45] A token's two bounds in words: "its ceiling is 100; its byte limit is 1,000,000". */
export const boundsText = (ceiling: number): string => `its ceiling is ${ceiling}; ${byteLimitText(ceiling)}`;

/** [AGENT-30] [AGENT-45] A refusal in words: what the step would change or add, and what the token has left this hour. */
export function ceilingText(r: CeilingRefusal, ceiling: number): string {
  const tasks = r.noTask
    ? 'This changes no task but counts as one'
    : `This would change ${plural(r.step.tasks, 'task', 'tasks')}`;
  const bytes = `add ${bytesText(r.step.bytes)} bytes`;
  if (r.tasks && r.bytes)
    return `${tasks}${r.noTask ? ', and would' : ' and'} ${bytes}; this token can change ${r.tasks.remaining} more and add ${bytesText(r.bytes.remaining)} more this hour (${boundsText(ceiling)}).`;
  if (r.bytes)
    return `This would ${bytes}; this token can add ${bytesText(r.bytes.remaining)} more this hour (${byteLimitText(ceiling)}).`;
  return `${tasks}; this token can change ${r.tasks?.remaining ?? 0} more this hour (its ceiling is ${ceiling}).`;
}

/** "is" or "are", as a count left takes it. */
const left = (n: number, text: string) => `${text} ${n === 1 ? 'is' : 'are'} left`;

/** [AGENT-30] [AGENT-45] The question to the person past a token's ceiling (ADR 250 decision 8): its numbers, and one call allowed. */
export function ceilingQuestion(name: string, r: CeilingRefusal, ceiling: number): string {
  const wants = [
    ...(r.tasks
      ? [r.noTask ? 'make a change that counts as one task' : `change ${plural(r.step.tasks, 'task', 'tasks')}`]
      : []),
    ...(r.bytes ? [`add ${bytesText(r.step.bytes)} bytes`] : []),
  ].join(' and ');
  const bounds = [
    ...(r.tasks
      ? [`its ceiling is ${ceiling} an hour, and ${left(r.tasks.remaining, String(r.tasks.remaining))}`]
      : []),
    ...(r.bytes
      ? [
          `its byte limit is ${bytesText(byteLimit(ceiling))} an hour, and ${left(r.bytes.remaining, bytesText(r.bytes.remaining))}`,
        ]
      : []),
  ].join('; ');
  return `${name} wants to ${wants}${r.label ? ` (${r.label})` : ''}; ${bounds}. Allow this once?`;
}

/** [AGENT-30] What the question's one field says. */
export const ALLOW_FIELD_TEXT = 'Allow this one call';

/**
 * [AGENT-30] Past the ceiling with a client that can't ask the person: how the person raises it instead. `command` is the
 * service's, which owns the command's syntax and quotes the token's name in it.
 */
export const ceilingRaiseText = (command: string): string =>
  `This client can’t ask the person to allow it. The person can raise this token’s ceiling on the agent’s machine: ${command}.`;

/** [AGENT-30] The person said no (or closed the question): nothing written, and not asked again for this call. */
export const NOT_ALLOWED_TEXT = 'The person didn’t allow this call, so nothing was written.';

/** [AGENT-30] An answer that doesn't belong to this call (altered, another call's or token's, used already, or too old). */
export const ANSWER_NOT_THIS_CALL_TEXT =
  'That answer doesn’t belong to this call, or has been used or has expired: call again to be asked afresh.';
