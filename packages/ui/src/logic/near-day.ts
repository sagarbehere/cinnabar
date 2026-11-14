// [UI-12] [VIEW-18] The near days' words, written once: the date chips, a date group's heading, a pane's date and the Trash's
// time each take theirs from here (R-478; signature `near-day-literal`).
import { addDays } from '@cinnabar/filter';

/** The words themselves. */
export const NEAR_DAY_WORDS = { yesterday: 'Yesterday', today: 'Today', tomorrow: 'Tomorrow' } as const;

export type NearDayWord = (typeof NEAR_DAY_WORDS)[keyof typeof NEAR_DAY_WORDS];

/** Yesterday, today or tomorrow by its word; else null. Each caller shows the ones it says. */
export function nearDayWord(date: string, today: string): NearDayWord | null {
  if (date === today) return NEAR_DAY_WORDS.today;
  if (date === addDays(today, 1)) return NEAR_DAY_WORDS.tomorrow;
  return date === addDays(today, -1) ? NEAR_DAY_WORDS.yesterday : null;
}
