// [UI-104] ADR 204 decision 20: what reopening a task says of its series: a series' own done occurrence, reopened, whose
// series is live and still repeats, names that series' date. Read by `reopenTasks`; reads, writes nothing.
import type { IsoDate } from '@cinnabar/filter';
import type { Row } from '@cinnabar/storage/adapter';
import type { CoreContext } from './context';
import { ownGroupOf } from './date-group';
import { storedTitle } from './query';
import { ANCHOR_FIELD, readRecurrence } from './recurrence';
import { occurrenceSeries } from './repeat-shown';
import { liveTaskOrNull } from './tasks';

/** [UI-104] A task reopened (its title as stored), and for a series' own done occurrence whose series is live and repeats, that series' date. */
export interface Reopened {
  id: string;
  title: string;
  series: { next: IsoDate | null } | null;
}

/** [UI-104] ADR 204 decision 20: the tasks `rows` reopened, each with its series where it is a done occurrence of one that still repeats (its anchor's own date). */
export async function reopenedSeries(ctx: CoreContext, rows: readonly Row[]): Promise<Reopened[]> {
  return Promise.all(rows.map(async (row) => {
    const id = occurrenceSeries(row);
    const series = id === undefined ? null : await liveTaskOrNull(ctx, id);
    const repeat = series && readRecurrence(series.recurrence);
    const next = series && repeat && repeat !== 'unreadable' ? { next: ownGroupOf(ANCHOR_FIELD[repeat.anchor], series).date } : null;
    return { id: String(row.id), title: storedTitle(row.title), series: next };
  }));
}
