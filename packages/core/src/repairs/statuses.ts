// [DATA-06] A task row whose stored status is neither `open` nor `done`, as only another device or an
// older version could write (ADR 113): every reader already reads it as `open` (`status.ts`).
import type { CoreContext } from '../context';
import { plural } from '../plural';
import { readAheadTx } from '../chunks';
import { strayStatus } from '../status';
import { inTx } from '../tx';

/**
 * Writes `open`, with `completed_at` cleared (they move together, §4 rule 6), into each such row, in id
 * order, signed `repair`. Nothing the person sees changes, so it has no toast. Returns the ids it repaired.
 */
export async function repairStatuses(ctx: CoreContext): Promise<string[]> {
  const rows = await ctx.storage.query<{ id: string }>({
    sql: `SELECT id FROM task WHERE ${strayStatus()} ORDER BY id`,
    params: [],
  });
  if (!rows.length) return [];
  await inTx(ctx, async (tx) => {
    await readAheadTx(
      tx,
      ctx,
      'task',
      rows.map((r) => r.id),
    ); // B-86
    for (const r of rows) await tx.update('task', r.id, { status: 'open', completed_at: null });
  });
  ctx.logger.warn(
    `Read ${plural(rows.length, 'task row', 'task rows')} with an unknown status as open, and wrote it so.`,
    rows.map((r) => r.id),
  );
  return rows.map((r) => r.id);
}
