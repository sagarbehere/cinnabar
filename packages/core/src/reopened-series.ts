// [UI-104] ADR 204 decision 20: what reopening a task says of its series: a series' own done occurrence, reopened, whose
// series is live and still repeats, names that series' date. Read by `reopenTasks`; reads, writes nothing.
import type { IsoDate } from '@cinnabar/filter';
import type { Row } from '@cinnabar/storage/adapter';
import type { CoreContext } from './context';
import { ownGroupOf } from './date-group';
import { storedTitle } from './query';
import { ANCHOR_FIELD, readRecurrence } from './recurrence';
import { occurrenceSeries } from './repeat-shown';
import { inChunks } from './chunks';
import { statusOf } from './status';
import { taskIs } from './lifecycle';

/** [UI-104] A task reopened (its title as stored), and for a series' own done occurrence whose series is live and repeats, that series' date. */
export interface Reopened {
  id: string;
  title: string;
  series: { next: IsoDate | null } | null;
}

/**
 * [UI-104] ADR 204 decision 20: the tasks `rows` reopened, each with its series where it is a done occurrence of one that
 * still repeats: live, open (one whose last occurrence was completed is done, its repeat kept: ended) and its repeat read;
 * its anchor's own date. The series are read together, one query per `IN_CHUNK` (B-85), whatever the number reopened.
 */
export async function reopenedSeries(ctx: CoreContext, rows: readonly Row[]): Promise<Reopened[]> {
  const seriesIds = [...new Set(rows.flatMap((row) => occurrenceSeries(row) ?? []))];
  const found = await inChunks(seriesIds, (chunk, marks) => ctx.storage.query({ sql: `SELECT * FROM task WHERE id IN (${marks}) AND ${taskIs('live')}`, params: chunk }));
  const nextOf = new Map(found.flatMap((series) => {
    const repeat = readRecurrence(series.recurrence);
    const repeats = statusOf(series.status) === 'open' && repeat !== null && repeat !== 'unreadable';
    return repeats ? [[String(series.id), { next: ownGroupOf(ANCHOR_FIELD[repeat.anchor], series).date }] as const] : [];
  }));
  return rows.map((row) => {
    const id = occurrenceSeries(row);
    return { id: String(row.id), title: storedTitle(row.title), series: (id !== undefined && nextOf.get(id)) || null };
  });
}
