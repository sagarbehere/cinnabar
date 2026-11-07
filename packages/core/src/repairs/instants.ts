// [DATA-50] A fixed time whose instant is missing or unreadable (ADR 200 decision 6): written by a device that didn't know the
// time's zone, or by another client. Every reader shows no time until it is filled in.
import { DATE_FIELDS, DATE_GROUPS, isIsoDate, isTimeOfDay, type DateField, type DateGroupColumns } from '@cinnabar/filter';
import type { Row } from '@cinnabar/storage/adapter';
import { isInstant, isKnownZone } from '../clock';
import type { CoreContext } from '../context';
import { readAheadTx } from '../chunks';
import { dateGroup } from '../date-group';
import { plural } from '../plural';
import { isInstantSql } from '../tasks-view';
import { inTx } from '../tx';

/** The fixed groups: due and deadline, with their columns. */
const FIXED = DATE_FIELDS.flatMap((f) => {
  const g: DateGroupColumns = DATE_GROUPS[f];
  return 'at' in g ? [{ field: f as DateField, ...g }] : [];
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
      const [date, time, zone] = [row[g.field], row[g.time], row[g.zone]];
      const repairable = isIsoDate(date) && isTimeOfDay(time) && isKnownZone(zone) && !isInstant(row[g.at]);
      return repairable ? [dateGroup(g.field, date, time, zone)] : [];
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
