// [VIEW-20] ADR 203: which tasks a view sorted by hand with "Times first" shows in its "At a time" section, and in what order.
// The one rule: the layout (`displayOutline`) asks it, and the moves ask the rows it drew.
import { ordinal, type IsoDate } from '@cinnabar/filter';
import type { SortField } from './sorting';

/** A date as shown ([DATA-48]): its day and its time there, or none. */
type Shown = { day: IsoDate; time: string | null } | null | undefined;

/**
 * [VIEW-20] A task's time in the section: the earlier of its do and due times on `today` as shown, or null when neither date is
 * today with a time (a deadline's time doesn't count: a limit, not an appointment).
 */
export function sectionTime(doDate: Shown, due: Shown, today: IsoDate): string | null {
  const times = [doDate, due].flatMap((d) => (d && d.day === today && d.time !== null ? [d.time] : []));
  return times.sort(ordinal)[0] ?? null;
}

/** [VIEW-20] Two section times in the switch's direction (`HH:MM`, so their text orders them); 0 on a tie, which the tree's order breaks. */
export const compareSectionTimes = (a: string, b: string, dir: SortField['dir']): number => ordinal(a, b) * (dir === 'desc' ? -1 : 1);
