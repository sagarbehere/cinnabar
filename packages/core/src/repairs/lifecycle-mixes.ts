// [DATA-37] A task row whose lifecycle columns disagree, as two devices' partial writes or an older
// version can leave it (ADR 082 decision 3, ADR 087 decision 4).
import type { CoreContext } from '../context';
import { lifecycleMixed, settledLifecycle } from '../lifecycle';
import { plural } from '../plural';
import { readAheadTx } from '../chunks';
import { inTx } from '../tx';

/**
 * Settles each mixed task row in the state every reader already shows it in, keeping its times, in id
 * order, signed `repair`. Nothing the person sees changes, so it has no toast. Returns the ids it settled.
 */
export async function repairLifecycleMixes(ctx: CoreContext): Promise<string[]> {
  const rows = await ctx.storage.query<{
    id: string;
    isDeleted: number | null;
    deleted_at: string | null;
    purged_at: string | null;
  }>({
    sql: `SELECT id, isDeleted, deleted_at, purged_at FROM task WHERE ${lifecycleMixed()} ORDER BY id`,
    params: [],
  });
  if (!rows.length) return [];
  const at = ctx.clock.now(); // [DATA-37] a row in the Trash without a time is settled at the repair's (ADR 090)
  await inTx(ctx, async (tx) => {
    await readAheadTx(
      tx,
      ctx,
      'task',
      rows.map((r) => r.id),
    ); // B-86
    for (const r of rows) {
      const settled = settledLifecycle(r, at);
      if (settled) await tx.update('task', r.id, settled);
    }
  });
  ctx.logger.warn(
    `Settled ${plural(rows.length, 'task row', 'task rows')} whose lifecycle columns disagreed.`,
    rows.map((r) => r.id),
  );
  return rows.map((r) => r.id);
}
