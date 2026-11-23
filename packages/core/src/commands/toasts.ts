// The toast a command's events call for, worded here (ADR 061): one decision, by kind, whatever
// order the events arrived in. Dates are filter's day text (`formatDayDate`, as of the words' clock, R-477); task
// titles and option labels the caller shows.
import { BUILTIN_FIELDS, formatDayDate, isIsoDate, ordinal, type Change } from '@cinnabar/filter';
import type { RulePlan } from '../drop-rules';
import type { ViewApplyResult } from '../into-view';
import type { GroupDrop } from '../group-drop';
import { importToastText } from '../export';
import { plural } from '../plural';
import type { CommandEvent } from './registry';
import { seriesToast } from './series-words';
import type { CommandToast, ToastWords } from './toast-words';

export type { CommandToast, ToastWords } from './toast-words';
import { quotedTitle } from '../title-text';

/** A change that sets a value: "Do date → Sun 27 Sep", "Priority → P1", "moved under “Todo app”". */
function describeSet(c: Extract<Change, { action: 'set' }>, field: string, words: ToastWords): string {
  if (c.field === 'parent_id') {
    const title = words.titleOf(String(c.value));
    return `moved under ${title === undefined ? 'a task' : quotedTitle(title)}`; // never a word quoted as a title (review F1 of bab4cd5)
  }
  const value = isIsoDate(c.value)
    ? formatDayDate(c.value, words.clock.today())
    : (words.valueText(c.field, c.value) ?? String(c.value));
  return `${field} → ${value}`;
}

function describeChange(c: Change, words: ToastWords): string {
  const field = words.nameOf(c.field); // ADR 229: by the name people see, a property's or a built-in field's
  if (c.field === 'inbox') return c.action === 'set' && c.value === true ? 'into the Inbox' : 'out of the Inbox';
  if (c.field === 'someday' && c.action === 'set' && c.value === false) return 'out of Someday'; // [DATA-64] ADR 216's amendment
  if (c.action === 'clear') return c.field === 'parent_id' ? 'moved to the top level' : `${field} cleared`;
  const sign = c.action === 'add' ? '+' : '−';
  if (c.field === 'tags') return `${sign}#${c.value}`;
  if (c.action === 'set') return describeSet(c, field, words);
  return `${field} ${sign}${words.valueText(c.field, c.value) ?? c.value}`;
}

/** ADR 229: a message starts with a capital, whatever its first change's words ("into the Inbox"). */
export const sentence = (text: string): string => text.charAt(0).toUpperCase() + text.slice(1);

/**
 * ADR 229: one order for every list of changes, whoever made it (a drop's plan, a step's rows): the built-in fields in the
 * catalogue's order, then the properties by key, the place last ("Priority → P2 · moved under “Todo app”").
 */
const rank = (field: string): number => {
  if (field === 'parent_id') return Number.MAX_SAFE_INTEGER;
  const builtin = BUILTIN_FIELDS.findIndex((f) => f.name === field);
  return builtin >= 0 ? builtin : BUILTIN_FIELDS.length;
};
const inOrder = (changes: readonly Change[]): Change[] =>
  [...changes].sort((a, b) => rank(a.field) - rank(b.field) || ordinal(a.field, b.field));

/** [DROP-09] What a drop changed, e.g. "Do date → Sun 27 Sep · Deadline → Sun 4 Oct" (the toast and the drag callout). */
export function dropChangesText(changes: readonly Change[], words: ToastWords): string {
  return inOrder(changes)
    .map((c) => describeChange(c, words))
    .join(' · ');
}

/**
 * [TREE-06] ADR 229 decision 3: the value a drop into a group gives, in [UI-72]'s words, "Priority → P2", "Priority cleared":
 * the drag's hint, as the step's toast will say it (`stepLabel`).
 */
export function groupDropText(into: Pick<GroupDrop, 'property' | 'value'>, words: ToastWords): string {
  const field = into.property.key;
  return dropChangesText(
    [into.value === null ? { field, action: 'clear' } : { field, action: 'set', value: into.value }],
    words,
  );
}

/**
 * [DROP-05] [DROP-09] What a drag shows over a view before the drop: "Already in Upcoming: nothing
 * changes.", or what would change, "(for each of 3 tasks)" when several are dragged.
 */
export function dropPreviewText(
  plan: Extract<RulePlan, { ok: true }>,
  viewName: string,
  tasks: number,
  words: ToastWords,
): string {
  if (plan.alreadyMatches) return `Already in ${viewName}: nothing changes.`;
  return sentence(
    `${dropChangesText(plan.changes, words)}${tasks > 1 ? ` (for each of ${plural(tasks, 'task', 'tasks')})` : ''}`,
  );
}

/** [DROP-09] What a drop on a view changed, by its plan: one task's changes, or how many moved; null when none did. */
export function dropChangedText(
  e: { viewName: string; results: readonly ViewApplyResult[] },
  words: ToastWords,
): string | null {
  const changed = e.results.filter((r) => r.outcome === 'changed');
  if (changed.length === 1) return sentence(dropChangesText(changed[0]!.changes, words));
  return changed.length > 1 ? `${plural(changed.length, 'task', 'tasks')} moved to ${e.viewName}` : null;
}

/**
 * [DROP-09] Changed: the step's label (ADR 229: its words, `stepLabel`, the same its undo shows), else what changed; none:
 * why not (no Undo).
 */
function dropToast(e: Extract<CommandEvent, { type: 'drop' }>, words: ToastWords, label?: string): CommandToast {
  const changed = dropChangedText(e, words);
  if (changed !== null) return { message: label ?? changed, undo: true };
  const failed = e.results.find((r) => r.outcome === 'failed');
  return { message: failed?.message ?? `Already in ${e.viewName}`, undo: false };
}

/**
 * [CMD-46] What an undo or redo that kept rows changed since says, after the step's label (which may
 * hold a title in quotes of its own): "Due date → Fri 27 Nov: undone, except 1 task that changed since.", or
 * "Due date → Fri 27 Nov: can’t be undone, it changed since." when it put back nothing.
 */
function keptText(e: Extract<CommandEvent, { type: 'kept' }>): string {
  const [done, cant] = e.step === 'undo' ? ['undone', 'can’t be undone'] : ['redone', 'can’t be redone'];
  if (!e.applied) return `${e.label}: ${cant}, it changed since.`;
  const what = e.tasks ? `${plural(e.tasks, 'task', 'tasks')} that changed since` : 'what changed since';
  return `${e.label}: ${done}, except ${what}.`;
}

/** [EXP-01] [UI-91] An export's file saved: written, shared, or handed to the browser's download. */
export const EXPORT_DONE = 'Exported all data';

/**
 * The toast for a command's events, or null: an undo or redo that kept rows ([CMD-46]), a new task's note ([CMD-20], [CMD-60]),
 * a step that moved a series ([UI-104]), a drop's outcome, else the undo label ([CMD-30]), else the import message ([EXP-06]).
 * An export says `EXPORT_DONE` only once its file is saved, which the app knows and this doesn't ([UI-91]).
 */
export function toastFor(events: readonly CommandEvent[], words: ToastWords): CommandToast | null {
  const of = <T extends CommandEvent['type']>(type: T) =>
    events.find((e): e is Extract<CommandEvent, { type: T }> => e.type === type);
  const kept = of('kept');
  if (kept) return { message: keptText(kept), undo: false };
  const note = events.find((e) => e.type === 'created' && e.kind === 'task' && e.note); // ADR 204 decision 20: before a series (its repeat is in it, [CMD-60])
  if (note?.type === 'created' && note.kind === 'task' && note.note) return { message: note.note, undo: true };
  const series = of('series'); // ADR 204 decision 20: before the drop's words, whose changes went to the copy (B-133)
  if (series) return seriesToast(series, words);
  const drop = of('drop');
  if (drop) return dropToast(drop, words, of('undoable')?.label);
  const unchanged = of('unchanged');
  if (unchanged) return { message: unchanged.message, undo: false };
  const undoable = of('undoable');
  if (undoable) return { message: undoable.label, undo: true };
  const imported = of('imported');
  return imported ? { message: importToastText(imported), undo: false } : null;
}
