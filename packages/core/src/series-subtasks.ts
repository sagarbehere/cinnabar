// [DATA-56] A series' subtasks when it moves forward (ADR 200 decision 24, D133): of the tasks a step completes whose plan
// is to move forward, which do (none below another that does), and which subtasks below them are reset for the next
// occurrence, each with the copy it gets under its nearest copied ancestor's copy. A done copy, and all below one, is history:
// never reset or copied.
import type { IsoDate } from '@cinnabar/filter';
import type { Row } from '@cinnabar/storage/adapter';
import { inChunks } from './chunks';
import { instantOrNull } from './clock';
import { copyIdOf, type Occurrence } from './done-copy';
import { taskIs } from './lifecycle';
import { compareOrder } from './ordering';
import { textOrNull } from './query';
import { statusOf } from './status';
import { inTreeOrder, walkDown } from './tree';
import type { StepContext, Tx } from './tx';

/** What a step's moves forward do to the tree ([DATA-56]): a candidate that isn't reset moves forward. */
export interface SeriesTrees {
  /** Each subtask reset for its series' next occurrence: its row as stored, and the series. */
  resets: ReadonlyMap<string, { row: Row; series: string }>;
  /** Every copy to write, each series' and its subtasks', a parent copy before the copies under it. */
  copies: readonly Occurrence[];
}

/** The series a task is under, as the walk down carries it: its id, occurrence date, and the copy a reset task's copy goes under. */
type Above = { id: string; date: IsoDate; copy: string } | null;

const isCopy = (row: Row): boolean => typeof row.repeat_of === 'string';

/**
 * [DATA-56] `candidates` (each task whose completion would move it forward, with its occurrence's date) and the tasks
 * below them, walked in the outline's order: a candidate under none that moves forward (or under a copy) moves forward;
 * below it, each task that isn't a copy and is done, or completed in this step (`completing`), is reset and copied.
 */
export async function seriesTreesTx(
  tx: Tx,
  ctx: Pick<StepContext, 'storage'>,
  candidates: ReadonlyMap<string, IsoDate>,
  completing: ReadonlySet<string>,
): Promise<SeriesTrees> {
  const rows = await treeRowsTx(tx, ctx, [...candidates.keys()]);
  const under = new Map<string, Above>();
  const resets = new Map<string, { row: Row; series: string }>();
  const copies: Occurrence[] = [];
  const advance = (id: string, row: Row) => {
    const occurrence: Occurrence = { row, series: { id, date: candidates.get(id) as IsoDate } };
    copies.push(occurrence);
    under.set(id, { ...occurrence.series, copy: copyIdOf(ctx, occurrence) });
  };
  const nodes = [...rows.values()].map((row) => ({
    id: String(row.id),
    parent_id: textOrNull(row.parent_id),
    order_key: String(row.order_key ?? ''),
    row,
  }));
  for (const {
    row: { id, parent_id, row },
  } of inTreeOrder(nodes, () => compareOrder)) {
    const above = parent_id === null ? null : (under.get(parent_id) ?? null);
    if (above === null || isCopy(row)) {
      if (candidates.has(id)) advance(id, row);
      else under.set(id, null);
    } else if (statusOf(row.status) === 'done' || completing.has(id)) {
      const occurrence: Occurrence = {
        row,
        series: { id: above.id, date: above.date },
        sub: { under: above.copy, completedAt: completing.has(id) ? null : instantOrNull(row.completed_at) },
      }; // [DATA-43] R-479: a time that isn't an instant: none, the step's
      resets.set(id, { row, series: above.id });
      copies.push(occurrence);
      under.set(id, { ...above, copy: copyIdOf(ctx, occurrence) });
    } else under.set(id, above);
  }
  // A candidate in a parent loop sync stored and the repair hasn't fixed has no place in the outline ([TREE-08]): it moves forward alone.
  for (const id of candidates.keys()) if (!under.has(id)) advance(id, rows.get(id) as Row);
  return { resets, copies };
}

/** The candidates' rows (read ahead by `tx.complete`) and every live task below them, read in one walk per `IN_CHUNK` and handed to the step. */
async function treeRowsTx(
  tx: Tx,
  ctx: Pick<StepContext, 'storage'>,
  ids: readonly string[],
): Promise<Map<string, Row>> {
  const below = await inChunks(ids, (chunk, marks) =>
    ctx.storage.query({
      sql: `WITH RECURSIVE ${walkDown('sub', `SELECT id AS root, id FROM task WHERE id IN (${marks})`, taskIs('live', 'c'))}
          SELECT DISTINCT t.* FROM sub JOIN task t ON t.id = sub.id WHERE sub.id <> sub.root`,
      params: chunk,
    }),
  );
  tx.readAhead(
    'task',
    below.map((r) => String(r.id)),
    below,
  );
  const rows = new Map<string, Row>(ids.map((id) => [id, tx.storedAhead('task', id) as Row]));
  for (const r of below) rows.set(String(r.id), r);
  return rows;
}
