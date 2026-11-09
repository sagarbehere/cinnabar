// [UI-08] [UI-12] What "overdue" means (ADR 075, move 5): a meaning, not a look, so the agent's
// `list_tasks` and the phone judge it as the desktop does. ui only chooses the tone and the words.
import { minuteAfter } from './clock';
import type { DayTime } from './shown-date';

/** [UI-08] [VIEW-10] An open task whose do date is before today. `today`: YYYY-MM-DD, from the clock. */
export function isOverdue(task: { status?: unknown; do_date?: unknown }, today: string): boolean {
  return task.status === 'open' && typeof task.do_date === 'string' && task.do_date !== '' && task.do_date < today;
}

/** [UI-12] [UI-99] A due date against today, and for one today with a fixed time, the moment it becomes overdue (epoch ms). */
export type DueState = { state: 'overdue' | 'later' } | { state: 'today'; overdueFrom?: number };

/**
 * [UI-12] [UI-99] A task's due date as shown (`due`, its `shownDate`: the viewer's day and time) against today: before
 * it, overdue; after it, later; today, and with a fixed time (`at`, its instant), overdue from the minute after that
 * time (ADR 200 decision 12): due at 09:30, from 09:31.
 */
export function dueState(due: Pick<DayTime, 'time'> & { day: string }, o: { today: string; at: unknown }): DueState {
  if (due.day !== o.today) return { state: due.day < o.today ? 'overdue' : 'later' };
  if (due.time === null || typeof o.at !== 'string') return { state: 'today' };
  return { state: 'today', overdueFrom: minuteAfter(o.at) };
}
