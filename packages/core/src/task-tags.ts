// A task's tags written and read: one row per tag ([DATA-24]), each checked as every writer stores it.
// Tags as a set (ranking, usage, renaming) are `tags.ts` and `operations/tags.ts`.
import { normalizeTag, tagProblem, type Change } from '@cinnabar/filter';
import { CoreError, type CoreContext } from './context';
import { inChunks } from './chunks';
import { groupBy } from './group-by';
import { taskTagId } from './ids';
import { deleted, notDeleted, revived } from './lifecycle';
import type { Tx } from './tx';

/**
 * What a stored tag needs, or null ([DATA-08], [DATA-38]): normalised, and one word. An import asks it
 * of every tag in the file ([EXP-09], ADR 088).
 */
export function storedTagProblem(tag: string): string | null {
  if (!normalizeTag(tag)) return 'A tag can’t be empty.';
  if (normalizeTag(tag) !== tag) return `A tag is stored lowercase, without “#” (“${normalizeTag(tag)}”).`;
  const problem = tagProblem(tag);
  return problem ? `A tag can’t contain ${problem}.` : null;
}

/** [DATA-08] "#Work" → "work" (filter's `normalizeTag`), refusing a tag with nothing left. */
export function normalizeTagOrThrow(tag: string): string {
  const t = normalizeTag(tag);
  if (!t) throw new CoreError('A tag can’t be empty.');
  return t;
}

/** [DATA-08] [DATA-38] A tag as every writer stores it: normalised, and one word, else refused; [DROP-13] a drop's copy's too. */
export function checkedTag(tag: string): string {
  const t = normalizeTagOrThrow(tag);
  const problem = tagProblem(t);
  if (problem) throw new CoreError(`A tag can’t contain ${problem}.`);
  return t;
}

/**
 * [DATA-09] Signs the task when the step's writes since `before` (`tx.writes`) changed a row: a task whose tags or values
 * a write left as they were isn't signed (B-98: a Clear on every task selected signed the 8,000 that held no value).
 */
export async function signIfChanged(tx: Tx, taskId: string, before: number): Promise<void> {
  if (tx.writes > before) await tx.touch('task', taskId);
}

/** [DATA-63] A tag added to a task by a decision about it, for the step's end (a rename or merge adds rows, deciding nothing). */
const ADDED: readonly Change[] = [{ field: 'tags', action: 'add', value: '' }];

/** Adds `tag` to the task and signs it when that wrote a row; [DATA-63] a tag added is a decision. */
export async function addTagTx(tx: Tx, ctx: CoreContext, taskId: string, tag: string): Promise<void> {
  const before = tx.writes;
  await addTagRowTx(tx, ctx, taskId, tag);
  if (tx.writes > before) tx.decide(taskId, ADDED);
  await signIfChanged(tx, taskId, before);
}

/** A task's row for `tag`, checked and written (or brought back from the Trash); the caller signs the task. */
export async function addTagRowTx(tx: Tx, ctx: CoreContext, taskId: string, tag: string): Promise<void> {
  const t = checkedTag(tag); // [DATA-38] one word
  await tx.upsert('task_tag', taskTagId(ctx, taskId, t), { task_id: taskId, tag: t, ...revived('task_tag') });
}

export async function removeTagTx(tx: Tx, ctx: CoreContext, taskId: string, tag: string): Promise<void> {
  const before = tx.writes;
  await removeTagRowTx(tx, ctx, taskId, normalizeTagOrThrow(tag));
  await signIfChanged(tx, taskId, before);
}

/** [DATA-24] A task's row for `tag` (already normalised), deleted: the one way a tag row goes (R-84). The caller signs the task. */
export async function removeTagRowTx(tx: Tx, ctx: CoreContext, taskId: string, tag: string): Promise<void> {
  await tx.upsert('task_tag', taskTagId(ctx, taskId, tag), { task_id: taskId, tag, ...deleted('task_tag') });
}

export async function tagsOf(ctx: CoreContext, taskId: string): Promise<string[]> {
  const rows = (await ctx.storage.query({
    sql: `SELECT tag FROM task_tag WHERE task_id = ? AND ${notDeleted()} ORDER BY tag`,
    params: [taskId],
  })) as { tag: string }[];
  return rows.map((r) => r.tag);
}

export async function setTagsTx(tx: Tx, ctx: CoreContext, taskId: string, tags: readonly string[]): Promise<void> {
  await writeTagsTx(tx, ctx, { taskId, from: await tagsOf(ctx, taskId), to: tags });
}

/** The tags of each of `ids` (live or not), by task, in order: one query per `IN_CHUNK` (B-85), not `tagsOf` per task. */
export async function tagsOfAll(ctx: CoreContext, ids: readonly string[]): Promise<Map<string, string[]>> {
  const rows = await inChunks(ids, (chunk, marks) =>
    ctx.storage.query<{ task_id: string; tag: string }>({
      sql: `SELECT task_id, tag FROM task_tag WHERE task_id IN (${marks}) AND ${notDeleted()} ORDER BY task_id, tag`,
      params: chunk,
    }),
  );
  return groupBy(
    rows,
    (r) => r.task_id,
    (r) => r.tag,
  );
}

/** A task's tag rows taken from `from` (what it holds, as read) to `to`: only the rows that differ are written, and the task signed when one is; [DATA-63] a tag added is a decision. */
export async function writeTagsTx(
  tx: Tx,
  ctx: CoreContext,
  w: { taskId: string; from: readonly string[]; to: readonly string[] },
): Promise<void> {
  const next = new Set(w.to.map(normalizeTagOrThrow));
  const current = new Set(w.from);
  const before = tx.writes;
  for (const t of next) if (!current.has(t)) await addTagRowTx(tx, ctx, w.taskId, t);
  if (tx.writes > before) tx.decide(w.taskId, ADDED); // [DATA-63] a tag added is a decision
  for (const t of current) if (!next.has(t)) await removeTagRowTx(tx, ctx, w.taskId, t);
  await signIfChanged(tx, w.taskId, before);
}
