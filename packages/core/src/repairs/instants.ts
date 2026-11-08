// [DATA-50] A fixed time whose instant is missing or unreadable (ADR 200 decision 6): written by a device that didn't know the
// time's zone, or by another client. Every reader shows no time until it is filled in.
import { DATE_GROUPS, type DateGroupColumns } from '@cinnabar/filter';
import type { Row } from '@cinnabar/storage/adapter';
import { isKnownZone } from '../clock';
import type { CoreContext } from '../context';
import { readAheadTx } from '../chunks';
import { dateGroup, FIXED_FIELDS, missingInstant } from '../date-group';
import { plural } from '../plural';
import { isInstantSql } from '../tasks-view';
import { inTx } from '../tx';

/** The fixed groups' columns. */
const FIXED = FIXED_FIELDS.flatMap((field) => {
  const g: DateGroupColumns = DATE_GROUPS[field];
  return 'at' in g ? [{ field, ...g }] : [];
});

/**
 * Fills in each such instant, in id order, signed `repair`, writing the whole group as read (so it wins or loses whole against
 * another device's edit, review S-08), only for a date, a time and a zone this device knows. An instant that is there and
 * reads is never touched, even one that doesn't fit (an older build moved the date alone: it means no time, decision 6).
 * Nothing the person sees changes but the time appearing, so it has no toast. Returns the ids it repaired.
 */
export async function repairInstants(ctx: CoreContext): Promise<string[]> {
  const columns = FIXED.flatMap((g) => [g.field, g.time, g.zone, g.at]);
  const missing = FIXED.map((g) => `(${g.time} IS NOT NULL AND NOT ${isInstantSql(g.at)})`).join(' OR ');
  const rows = await ctx.storage.query<Row & { id: string }>({ sql: `SELECT id, ${columns.join(', ')} FROM task WHERE ${missing} ORDER BY id`, params: [] });
  const writes = rows.flatMap((row) => {
    const groups = FIXED.flatMap((g) => {
      const missing = missingInstant(g.field, row);
      return missing && isKnownZone(missing.zone) ? [dateGroup(g.field, missing.date, missing.time, missing.zone)] : [];
    });
    return groups.length ? [{ id: row.id, values: Object.assign({}, ...groups) as Row }] : [];
  });
  if (!writes.length) return [];
  await inTx(ctx, async (tx) => {
    await readAheadTx(tx, ctx, 'task', writes.map((w) => w.id)); // B-86
    for (const w of writes) await tx.update('task', w.id, w.values);
  });
  ctx.logger.warn(`Filled in the instant of ${plural(writes.length, 'time', 'times')} that had none.`, writes.map((w) => w.id));
  return writes.map((w) => w.id);
}
