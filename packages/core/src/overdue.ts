// [UI-08] [UI-12] What "overdue" means (ADR 075, move 5): a meaning, not a look, so the agent's
// `list_tasks` and the phone judge it as the desktop does. ui only chooses the tone and the words.

/** [UI-08] [VIEW-10] An open task whose do date is before today. `today`: YYYY-MM-DD, from the clock. */
export function isOverdue(task: { status?: unknown; do_date?: unknown }, today: string): boolean {
  return task.status === 'open' && typeof task.do_date === 'string' && task.do_date !== '' && task.do_date < today;
}

/** [UI-12] A due date against today: before it (overdue), today, or later. */
export function dueState(date: string, today: string): 'overdue' | 'today' | 'later' {
  return date < today ? 'overdue' : date === today ? 'today' : 'later';
}
