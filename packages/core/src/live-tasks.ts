// Reading the live tasks a write is about: each refuses a task in the Trash or gone, in the same words, before
// anything is written.
import { storedName } from './one-line';
import type { Row, SqlValue } from '@cinnabar/storage/adapter';
import type { Status, TaskKind } from '@cinnabar/filter';
import { CoreError, type CoreContext } from './context';
import { inChunks } from './chunks';
import { isLiveRow, taskIs } from './lifecycle';
import { textOrNull } from './query';
import { statusOf } from './status';
import { kindOf } from './task-kind';
import type { Tx } from './tx';

/** R-321, R-345: what refusing a task that isn't live says, in every core reader that refuses one (`liveTask`, `liveTasks`, `liveTaskStates`, `setStatusesTx`). */
export const NO_SUCH_TASK = 'That task doesn’t exist.';

/**
 * A task that isn't deleted, as stored but for its status, read as every reader reads it (ADR 113: a
 * stored value that is neither reads `open`); throws when there is none.
 */
export async function liveTask(ctx: CoreContext, id: string): Promise<LiveTask> {
  const row = await liveTaskOrNull(ctx, id);
  if (!row) throw new CoreError(NO_SUCH_TASK);
  return row;
}

/** Refuses, in `liveTask`'s words, unless every one of `ids` is a live task: one query per `IN_CHUNK`, however many (R-317, R-321). */
export async function liveTasks(ctx: CoreContext, ids: readonly string[]): Promise<void> {
  const asked = [...new Set(ids)];
  const found = await inChunks(asked, (chunk, marks) =>
    ctx.storage.query<{ id: string }>({
      sql: `SELECT id FROM task WHERE id IN (${marks}) AND ${taskIs('live')}`,
      params: chunk,
    }),
  );
  if (found.length < asked.length) throw new CoreError(NO_SUCH_TASK);
}

/**
 * B-85: the live tasks among `ids`, in the order asked, each with its title, status and kind ([DATA-69]) read as every reader reads them
 * (R-219, ADR 113): one query per `IN_CHUNK`, however many; a task gone is refused, in `liveTask`'s words.
 */
export async function liveTaskStates(
  ctx: CoreContext,
  ids: readonly string[],
): Promise<{ id: string; title: string; status: Status; kind: TaskKind }[]> {
  const asked = [...new Set(ids)];
  const rows = await inChunks(asked, (chunk, marks) =>
    ctx.storage.query<{ id: string; title: SqlValue; status: SqlValue; kind: SqlValue }>({
      sql: `SELECT id, title, status, kind FROM task WHERE id IN (${marks}) AND ${taskIs('live')}`,
      params: chunk,
    }),
  );
  if (rows.length < asked.length) throw new CoreError(NO_SUCH_TASK); // R-321, R-345: refused as `liveTasks` refuses
  const byId = new Map(
    rows.map((r) => [r.id, { id: r.id, title: storedName(r.title), status: statusOf(r.status), kind: kindOf(r.kind) }]),
  );
  return asked.map((id) => byId.get(id) as { id: string; title: string; status: Status; kind: TaskKind });
}

/**
 * B-85, B-96: the stored rows of the live tasks `ids`, read in one query per `IN_CHUNK` and handed to the step (B-86),
 * so its writes to them read none alone; a task gone is refused, as `liveTask` words it, before anything is written.
 * B-99: a row the step was handed already (`storedAhead`) isn't read again: a step that writes its tasks one at a time
 * through here (Move to… on 10,000) reads them ahead once.
 */
export async function liveRowsAheadTx(tx: Tx, ctx: CoreContext, ids: readonly string[]): Promise<Row[]> {
  const asked = [...new Set(ids)];
  const unread = asked.filter((id) => !tx.storedAhead('task', id));
  const read = await inChunks(unread, (chunk, marks) =>
    ctx.storage.query({ sql: `SELECT * FROM task WHERE id IN (${marks}) AND ${taskIs('live')}`, params: chunk }),
  );
  tx.readAhead('task', unread, read);
  const rows = asked.flatMap((id) => {
    const row = tx.storedAhead('task', id);
    return row && isLiveRow('task', row) ? [row] : [];
  });
  if (rows.length < asked.length) throw new CoreError(NO_SUCH_TASK);
  return rows;
}

/** A live task's stored row, its title, status and parent read as every reader reads them (R-162, R-219). */
type LiveTask = Row & { title: string; status: Status; parent_id: string | null };

/** `liveTask` for a caller to whom a task gone is an answer, not an error (R-151): null when it isn't live. */
export async function liveTaskOrNull(ctx: CoreContext, id: string): Promise<LiveTask | null> {
  const [row] = await ctx.storage.query({ sql: `SELECT * FROM task WHERE id = ? AND ${taskIs('live')}`, params: [id] });
  return row
    ? { ...row, title: storedName(row.title), status: statusOf(row.status), parent_id: textOrNull(row.parent_id) }
    : null;
}
