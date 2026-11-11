// [UI-103] How a task's repeat is shown on its row (ADR 204 decisions 15 and 16): ↻ on a task with a repeat, muted when it
// can't be read, and on a done occurrence, with the words its tooltip and a screen reader say. Read from the row, not the
// `repeats` field: a done occurrence keeps no repeat ([DATA-57]), so its `repeats` is no while it still shows ↻.
import { readRecurrence } from './recurrence';
import { formatRepeat } from './repeat-phrase';
import { statusOf } from './status';

/** [UI-103] What a row's ↻ says: a repeat ("Repeats every Mon and Wed"), one that can't be read, or a done occurrence. */
export interface RepeatShown {
  kind: 'repeats' | 'unreadable' | 'occurrence';
  label: string;
}

/** [UI-103] The row's ↻, from its `tasks_v` columns (raw or decoded); null for a task that neither repeats nor is a done occurrence. */
export function repeatShown(row: Readonly<Record<string, unknown>>): RepeatShown | null {
  const repeat = readRecurrence(row.recurrence);
  if (repeat === 'unreadable') return { kind: 'unreadable', label: 'Repeat can’t be read' };
  if (repeat) return { kind: 'repeats', label: `Repeats ${formatRepeat(repeat)}` };
  // [DATA-57] the series' own done copy (a subtask's copy names the subtask in `copy_of`)
  const occurrence = typeof row.repeat_of === 'string' && (row.copy_of === null || row.copy_of === undefined) && statusOf(row.status) === 'done';
  return occurrence ? { kind: 'occurrence', label: 'Done occurrence of a repeating task' } : null;
}
