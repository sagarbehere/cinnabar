// The toast a command's events call for, worded here (ADR 061): one decision, by kind, whatever
// order the events arrived in. Dates are shown by the caller (ui's `formatDayDate`), as are task
// titles and option labels: core words, ui shows dates.
import { builtinName, isIsoDate, type Change } from '@cinnabar/filter';
import type { RulePlan } from '../drop-rules';
import { importToastText } from '../export';
import { plural } from '../plural';
import { ANCHOR_FIELD } from '../recurrence';
import type { Completion } from '../tx';
import type { CommandEvent } from './registry';
import { quotedTitle } from '../title-text';

/** How the caller shows what the words name. */
export interface ToastWords {
  formatDate: (date: string) => string;
  titleOf: (id: string) => string | undefined;
  /** A field's value as the value codec writes it (`fieldValueText`: an option's label, `1h 30m`, yes/no; [PROP-20]); none for a field it doesn't know. */
  valueText: (field: string, value: unknown) => string | undefined;
}

export interface CommandToast {
  message: string;
  /** Whether it offers Undo ([UI-72]). */
  undo: boolean;
}

/** A change that sets a value: "do → Sun 27 Sep", "priority → P1", "moved under “Todo app”". */
function describeSet(c: Extract<Change, { action: 'set' }>, field: string, words: ToastWords): string {
  if (c.field === 'parent_id') {
    const title = words.titleOf(String(c.value));
    return `moved under ${title === undefined ? 'a task' : quotedTitle(title)}`; // never a word quoted as a title (review F1 of bab4cd5)
  }
  const value = isIsoDate(c.value) ? words.formatDate(c.value) : (words.valueText(c.field, c.value) ?? String(c.value));
  return `${field} → ${value}`;
}

function describeChange(c: Change, words: ToastWords): string {
  const field = builtinName(c.field, 'word'); // a property by its key: toasts have no schema
  if (c.field === 'inbox') return c.action === 'set' && c.value === true ? 'into the Inbox' : 'out of the Inbox';
  if (c.action === 'clear') return c.field === 'parent_id' ? 'moved to top level' : `${field} cleared`;
  const sign = c.action === 'add' ? '+' : '−';
  if (c.field === 'tags') return `${sign}#${c.value}`;
  if (c.action === 'set') return describeSet(c, field, words);
  return `${field} ${sign}${words.valueText(c.field, c.value) ?? c.value}`;
}

/** [DROP-09] What a drop changed, e.g. "do → Sun 27 Sep · deadline → Sun 4 Oct" (the toast and the drag callout). */
export function dropChangesText(changes: readonly Change[], words: ToastWords): string {
  return changes.map((c) => describeChange(c, words)).join(' · ');
}

/**
 * [DROP-05] [DROP-09] What a drag shows over a view before the drop: "Already in Upcoming: nothing
 * changes.", or what would change, "(for each of 3 tasks)" when several are dragged.
 */
export function dropPreviewText(plan: Extract<RulePlan, { ok: true }>, viewName: string, tasks: number, words: ToastWords): string {
  if (plan.alreadyMatches) return `Already in ${viewName}: nothing changes.`;
  return `${dropChangesText(plan.changes, words)}${tasks > 1 ? ` (for each of ${plural(tasks, 'task', 'tasks')})` : ''}`;
}

/** [DROP-09] One task changed: what changed; several: how many moved; none: why not (no Undo). */
function dropToast(e: Extract<CommandEvent, { type: 'drop' }>, words: ToastWords): CommandToast {
  const changed = e.results.filter((r) => r.outcome === 'changed');
  if (changed.length === 1) return { message: dropChangesText(changed[0]!.changes, words), undo: true };
  if (changed.length > 1) return { message: `${plural(changed.length, 'task', 'tasks')} moved to ${e.viewName}`, undo: true };
  const failed = e.results.find((r) => r.outcome === 'failed');
  return { message: failed?.message ?? `Already in ${e.viewName}`, undo: false };
}

/** [UI-104] What a completed series' toast adds: its next date (and those passed over), its last, or the date it lacks. */
function seriesSuffix(c: Completion, words: ToastWords): string {
  if (c.outcome === 'advanced') return ` · next ${words.formatDate(c.next)}${c.skipped ? ` (${c.skipped} skipped)` : ''}`;
  if (c.outcome === 'ended') return ' · that was the last one';
  if (c.outcome === 'inert') return ` · no ${builtinName(ANCHOR_FIELD[c.anchor]).toLowerCase()} of its own to repeat from`;
  return '';
}

/**
 * [UI-104] ADR 204 decision 20: a step that completed a series. One task: "Completed “Water plants” · next Wed 18 Nov",
 * with the subtasks completed with it ("and 4 subtasks"); several: "Completed 3 tasks · 2 repeat".
 */
function seriesToast(e: Extract<CommandEvent, { type: 'series' }>, words: ToastWords): CommandToast {
  const [only] = e.asked;
  if (only && e.asked.length === 1) {
    const title = words.titleOf(only.id);
    const subtasks = e.others ? ` and ${plural(e.others, 'subtask', 'subtasks')}` : '';
    return { message: `Completed ${title === undefined ? 'a task' : quotedTitle(title)}${subtasks}${seriesSuffix(only, words)}`, undo: true };
  }
  const repeating = e.asked.filter((c) => c.outcome === 'advanced').length;
  return { message: `Completed ${plural(e.asked.length, 'task', 'tasks')}${repeating ? ` · ${repeating} repeat` : ''}`, undo: true };
}

/**
 * [CMD-46] What an undo or redo that kept rows changed since says, after the step's label (which may
 * hold a title in quotes of its own): "Set due date: undone, except 1 task that changed since.", or
 * "Set due date: can’t be undone, it changed since." when it put back nothing.
 */
function keptText(e: Extract<CommandEvent, { type: 'kept' }>): string {
  const [done, cant] = e.step === 'undo' ? ['undone', 'can’t be undone'] : ['redone', 'can’t be redone'];
  if (!e.applied) return `${e.label}: ${cant}, it changed since.`;
  const what = e.tasks ? `${plural(e.tasks, 'task', 'tasks')} that changed since` : 'what changed since';
  return `${e.label}: ${done}, except ${what}.`;
}

/**
 * The toast for a command's events, or null: an undo or redo that kept rows ([CMD-46]), a completed series ([UI-104]), a
 * drop's outcome, else a new task's note ([CMD-20]),
 * else the undo label ([CMD-30]), else the export or import message ([EXP-01], [EXP-06]).
 */
export function toastFor(events: readonly CommandEvent[], words: ToastWords): CommandToast | null {
  const of = <T extends CommandEvent['type']>(type: T) => events.find((e): e is Extract<CommandEvent, { type: T }> => e.type === type);
  const kept = of('kept');
  if (kept) return { message: keptText(kept), undo: false };
  const series = of('series'); // ADR 204 decision 20: before the drop's words, whose changes went to the copy (B-133)
  if (series) return seriesToast(series, words);
  const drop = of('drop');
  if (drop) return dropToast(drop, words);
  const note = events.find((e) => e.type === 'created' && e.kind === 'task' && e.note);
  if (note?.type === 'created' && note.kind === 'task' && note.note) return { message: note.note, undo: true };
  const undoable = of('undoable');
  if (undoable) return { message: undoable.label, undo: true };
  if (of('export')) return { message: 'Exported all data', undo: false };
  const imported = of('imported');
  return imported ? { message: importToastText(imported), undo: false } : null;
}
