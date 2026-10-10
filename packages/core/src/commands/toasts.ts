// The toast a command's events call for, worded here (ADR 061): one decision, by kind, whatever
// order the events arrived in. Dates are shown by the caller (ui's `formatDayDate`), as are task
// titles and option labels: core words, ui shows dates.
import { isIsoDate, type Change } from '@cinnabar/filter';
import { importToastText } from '../export';
import type { CommandEvent } from './registry';

/** How the caller shows what the words name. */
export interface ToastWords {
  formatDate(date: string): string;
  titleOf(id: string): string | undefined;
  labelOf(field: string, value: unknown): string | undefined;
}

export interface CommandToast {
  message: string;
  /** Whether it offers Undo ([UI-72]). */
  undo: boolean;
}

const FIELD_LABEL: Record<string, string> = { do_date: 'do', due_date: 'due', deadline: 'deadline', do_time: 'time', status: 'status', parent_id: 'parent' };

/** A change that sets a value: "do → Sun 27 Sep", "priority → P1", "moved under Todo app". */
function describeSet(c: Extract<Change, { action: 'set' }>, field: string, words: ToastWords): string {
  if (c.field === 'parent_id') return `moved under ${words.titleOf(String(c.value)) ?? 'a task'}`;
  const value = isIsoDate(c.value) ? words.formatDate(c.value) : (words.labelOf(c.field, c.value) ?? String(c.value));
  return `${field} → ${value}`;
}

function describeChange(c: Change, words: ToastWords): string {
  const field = FIELD_LABEL[c.field] ?? c.field;
  if (c.field === 'inbox') return c.action === 'set' && c.value === true ? 'into the Inbox' : 'out of the Inbox';
  if (c.action === 'clear') return c.field === 'parent_id' ? 'moved to top level' : `${field} cleared`;
  const sign = c.action === 'add' ? '+' : '−';
  if (c.field === 'tags') return `${sign}#${c.value}`;
  if (c.action === 'set') return describeSet(c, field, words);
  return `${field} ${sign}${words.labelOf(c.field, c.value) ?? c.value}`;
}

/** [DROP-09] What a drop changed, e.g. "do → Sun 27 Sep · deadline → Sun 4 Oct" (the toast and the drag callout). */
export function dropChangesText(changes: readonly Change[], words: ToastWords): string {
  return changes.map((c) => describeChange(c, words)).join(' · ');
}

/** [DROP-09] One task changed: what changed; several: how many moved; none: why not (no Undo). */
function dropToast(e: Extract<CommandEvent, { type: 'drop' }>, words: ToastWords): CommandToast {
  const changed = e.results.filter((r) => r.outcome === 'changed');
  if (changed.length === 1) return { message: dropChangesText(changed[0]!.changes, words), undo: true };
  if (changed.length > 1) return { message: `${changed.length} tasks moved to ${e.viewName}`, undo: true };
  const failed = e.results.find((r) => r.outcome === 'failed');
  return { message: failed?.message ?? `Already in ${e.viewName}`, undo: false };
}

/**
 * The toast for a command's events, or null: a drop's outcome, else a new task's note ([CMD-20]),
 * else the undo label ([CMD-30]), else the export or import message ([EXP-01], [EXP-06]).
 */
export function toastFor(events: readonly CommandEvent[], words: ToastWords): CommandToast | null {
  const of = <T extends CommandEvent['type']>(type: T) => events.find((e): e is Extract<CommandEvent, { type: T }> => e.type === type);
  const drop = of('drop');
  if (drop) return dropToast(drop, words);
  const note = events.find((e) => e.type === 'created' && e.note);
  if (note?.type === 'created' && note.note) return { message: note.note, undo: true };
  const undoable = of('undoable');
  if (undoable) return { message: undoable.label, undo: true };
  if (of('export')) return { message: 'Exported all data', undo: false };
  const imported = of('imported');
  return imported ? { message: importToastText(imported), undo: false } : null;
}
