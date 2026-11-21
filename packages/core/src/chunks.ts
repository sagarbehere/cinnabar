// Reading a long list of ids in chunks (R-61, ADR 063), and a step's rows read ahead that way (B-86). A module of its own,
// below query.ts and task-options.ts, which both read through it.
import type { Row, TableName } from '@cinnabar/storage/adapter';
import type { CoreContext } from './context';
import type { Tx } from './tx';

/**
 * How many ids one `IN (…)` read takes at most: an import's whole file, an undo's rows. A size chosen for
 * imports (ADR 063), not a limit measured in Evolu's SQLite (whose own bound on variables is far higher).
 */
const IN_CHUNK = 500;

/** `read` over `ids`, `IN_CHUNK` at a time, the results joined: every `IN (…)` read of a list that can be long (R-61). */
export async function inChunks<T>(
  ids: readonly string[],
  read: (chunk: readonly string[], marks: string) => Promise<T[]>,
): Promise<T[]> {
  const out: T[] = [];
  for (let i = 0; i < ids.length; i += IN_CHUNK) {
    const chunk = ids.slice(i, i + IN_CHUNK);
    out.push(...(await read(chunk, chunk.map(() => '?').join(', '))));
  }
  return out;
}

/** The stored rows of `table` with these ids, deleted ones included: an import's and undo's read. */
export const rowsWithIds = (
  ctx: Pick<CoreContext, 'storage'>,
  table: TableName,
  ids: readonly string[],
): Promise<Row[]> =>
  inChunks(ids, (chunk, marks) =>
    ctx.storage.query({ sql: `SELECT * FROM ${table} WHERE id IN (${marks})`, params: chunk }),
  );

/**
 * B-86: before a step writes each of `ids` (a branch deleted, restored or purged, the Trash emptied, a repair over a
 * list, a tag's or a property's rows), their rows read in one query per `IN_CHUNK` and handed to the step, which then reads none of them alone.
 */
export async function readAheadTx(
  tx: Tx,
  ctx: Pick<CoreContext, 'storage'>,
  table: TableName,
  ids: readonly string[],
): Promise<void> {
  tx.readAhead(table, ids, await rowsWithIds(ctx, table, ids));
}
