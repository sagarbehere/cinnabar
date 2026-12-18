// ADR 229: what a step changed on the tasks it acted on, read from what it wrote (its `ChangeSet`), in the one wording
// every change of a task's value has (`describeChange`): "Priority → P1", "Due date cleared", "+#work",
// "Priority → P2 · moved under “Todo app”", "3 tasks: Priority → P1". Two paths that make the same change read the same,
// and a toggle says which way it went.
import { DATE_FIELDS, DATE_GROUPS, FLAG_FIELDS, type Change, type Literal } from '@cinnabar/filter';
import { plural, sentence } from '../plural';
import type { DeepReadonly } from '../commit-hook';
import { BOOKKEEPING, leftAs, type ChangeSet, type RowChange, type Tx } from '../tx';
import { parsedJson } from '../json';
import { isLiveRow } from '../lifecycle';
import { TASK_ROW_TABLES } from '../tables';
import { taskOf } from '../undo-rows';
import { dateValueGroup } from '../date-group';
import { kindOf } from '../task-kind';
import { queryTasks } from '../query';
import { dropChangesText } from './change-words';
import { toastWordsFor, type ToastWords } from './toast-words';
import { completedLabel, reopenedLabel } from './step-events';
import { stepKind } from './task-words';
import type { RunContext } from './registry';
import { undoable } from './undoable';

/** What one task's rows say it changed: its value changes, and whether it moved among its siblings alone. */
interface TaskChanges {
  changes: Change[];
  reordered: boolean;
  /** A change these words don't name (a title, a time alone, a date property's time): the step keeps its command's own words. */
  unnamed: boolean;
}

/** Columns a value change writes beside it, never a change of their own: a date's time, zone and instant; bookkeeping. */
const BESIDE = new Set<string>([
  BOOKKEEPING,
  'order_key',
  ...DATE_FIELDS.flatMap((f) => Object.values(DATE_GROUPS[f]) as string[]),
  'completed_at', // a status's (`COLUMN_GROUPS`)
]);
const FLAGS = new Set<string>(FLAG_FIELDS);
/** A task's columns these words name: its dates, its flags, its status (a drop on the Logbook), its kind and its parent. */
const NAMED = new Set<string>([...DATE_FIELDS, ...FLAG_FIELDS, 'parent_id', 'status', 'kind']);

const differs = (r: RowChange, column: string) => (r.after[column] ?? null) !== (r.original[column] ?? null);
const liveAfter = (r: RowChange) => isLiveRow(r.table, { ...r.original, ...r.after });
const liveBefore = (r: RowChange) => !r.created && isLiveRow(r.table, r.original);
const isLiteral = (v: unknown): v is Literal => ['string', 'number', 'boolean'].includes(typeof v);

/** A column of a task's row as the change it made; null for one that only follows another (or a flag following the parent). */
function taskColumn(r: RowChange, c: string): Change | 'unnamed' | null {
  if (BESIDE.has(c) || !differs(r, c)) return null;
  const value = r.after[c] ?? null;
  if (FLAGS.has(c) && value === null) return null; // made to follow the parent again, as a task moved under one is: part of the move
  if (!NAMED.has(c)) return 'unnamed';
  if (c === 'kind') return { field: c, action: 'set', value: kindOf(value) }; // [DATA-69] none is a task's: "Kind → task"
  if (value === null) return { field: c, action: 'clear' };
  return { field: c, action: 'set', value: FLAGS.has(c) ? value === 1 : value };
}

/** A date whose time changed while its day didn't: the words don't know the time format, so the command's own words. */
const timeAlone = (r: RowChange) =>
  DATE_FIELDS.some((f) => !differs(r, f) && Object.values(DATE_GROUPS[f]).some((t) => t in r.after && differs(r, t)));

function taskRow(r: RowChange, into: TaskChanges): void {
  for (const c of Object.keys(r.after)) {
    const change = taskColumn(r, c);
    if (change === 'unnamed') into.unnamed = true;
    else if (change) into.changes.push(change);
  }
  if (differs(r, 'order_key') && !differs(r, 'parent_id')) into.reordered = true;
  if (timeAlone(r)) into.unnamed = true;
}

/** A row that holds one of a list (a tag, a multi-select's option): added when it came alive, removed when it went. */
function listRow(r: RowChange, field: string, value: string): Change | null {
  if (liveAfter(r) === liveBefore(r)) return null;
  return { field, action: liveAfter(r) ? 'add' : 'remove', value };
}

/** A property's own value as the step left it: cleared, or one piece (an option, a number, text, yes/no). */
function propRow(r: RowChange, field: string): Change | 'unnamed' | null {
  if (liveAfter(r) === liveBefore(r) && !differs(r, 'value')) return null;
  const raw = liveAfter(r) ? leftAs(r, 'value') : null;
  const value = typeof raw === 'string' ? parsedJson(raw)?.value : null;
  if (value === null || value === undefined) return { field, action: 'clear' };
  if (isLiteral(value)) return { field, action: 'set', value };
  const day = dateValueGroup(value); // a date property's: its day, as a built-in date's; with a time, its command's words
  return day.date !== null && day.time === null ? { field, action: 'set', value: day.date } : 'unnamed';
}

/** A row of a task's values as the change it made: none, or 'unnamed' for one these words can't say. */
function valueRow(r: RowChange, words: ToastWords): Change | 'unnamed' | null {
  if (r.table === 'task_tag') return listRow(r, 'tags', String(leftAs(r, 'tag') ?? ''));
  const field = words.keyOf(String(leftAs(r, 'property_id')));
  if (field === undefined) return 'unnamed';
  if (r.table === 'task_prop') return propRow(r, field);
  return listRow(r, field, String(leftAs(r, 'option_id') ?? '')); // a multi-select's option
}

const VALUE_TABLES = new Set<string>(TASK_ROW_TABLES);

/** Each of `ids`' changes in the step, by task. */
function changesByTask(
  set: DeepReadonly<ChangeSet>,
  ids: ReadonlySet<string>,
  words: ToastWords,
): Map<string, TaskChanges> {
  const out = new Map<string, TaskChanges>();
  const of = (id: string) => {
    if (!out.has(id)) out.set(id, { changes: [], reordered: false, unnamed: false });
    return out.get(id) as TaskChanges;
  };
  for (const r of set.rows) {
    const task = taskOf(r);
    if (task === null || !ids.has(task)) continue;
    if (r.table === 'task') taskRow(r, of(task));
    else {
      const c = VALUE_TABLES.has(r.table) ? valueRow(r, words) : 'unnamed';
      if (c === 'unnamed') of(task).unnamed = true;
      else if (c) of(task).changes.push(c);
    }
  }
  return out;
}

/** ADR 229: a field's value each task holds before and after a step, its own or one passed down ([PROP-17]). */
interface HeldValues {
  field: string;
  before: ReadonlyMap<string, unknown>;
  after: ReadonlyMap<string, unknown>;
}

/**
 * A drop into a group says the value each task holds after it, not only what it wrote (a value a new parent passes down
 * changes it too, and a value written but still passed down the same doesn't): `held`'s field replaces the rows' words.
 */
function withHeld(byTask: Map<string, TaskChanges>, held: HeldValues | undefined): Map<string, TaskChanges> {
  if (!held) return byTask;
  for (const [id, after] of held.after) {
    const t = byTask.get(id) ?? { changes: [], reordered: false, unnamed: false };
    t.changes = t.changes.filter((c) => c.field !== held.field);
    const value = after ?? null;
    if (value !== (held.before.get(id) ?? null))
      t.changes.unshift(
        value === null
          ? { field: held.field, action: 'clear' }
          : { field: held.field, action: 'set', value: value as Literal }, // a choice's option id: the only field a group drop holds
      );
    byTask.set(id, t);
  }
  return byTask;
}

/**
 * ADR 229: the step's words for what it changed on `ids`: each value change once, the place last ("moved under “X”"),
 * "Moved" for a reorder alone, "3 tasks: …" for several; null when it changed nothing on them, or something these
 * words don't name (the command's own label then).
 */
export function stepChangesText(
  set: DeepReadonly<ChangeSet>,
  ids: readonly string[],
  words: ToastWords,
  held?: HeldValues,
): string | null {
  const byId = withHeld(changesByTask(set, new Set(ids), words), held);
  const byTask = [...byId.values()].filter((t) => t.changes.length || t.reordered);
  if (!byTask.length || byTask.some((t) => t.unnamed)) return null;
  const seen = new Map<string, Change>();
  for (const c of byTask.flatMap((t) => t.changes)) seen.set(JSON.stringify(c), c);
  const changes = [...seen.values()];
  const dismissal = dismissalText(set, statusWritten(byId), changes, words);
  if (dismissal) return dismissal;
  const text = changes.length ? dropChangesText(changes, words) : 'moved'; // in the one order every list of changes has
  return sentence(byTask.length > 1 ? `${plural(byTask.length, 'task', 'tasks')}: ${text}` : text);
}

/** [UI-122] The tasks whose own changes in the step hold a status written: those a completion's words name. */
const statusWritten = (byId: ReadonlyMap<string, TaskChanges>): string[] =>
  [...byId].flatMap(([id, t]) => (t.changes.some((c) => c.field === 'status') ? [id] : []));

/**
 * [UI-122] ADR 260 decision 10: a step that completed or reopened reminders by writing their status (a drop or a move onto a
 * view whose rules do it, the agent's moves) says it as their completion does, "Dismissed “Dentist”", "Undismissed 2
 * reminders", its other changes after it; a task's, or a selection with a task among it, keeps "Status → done". Null: not so.
 */
function dismissalText(
  set: DeepReadonly<ChangeSet>,
  ids: readonly string[],
  changes: readonly Change[],
  words: ToastWords,
): string | null {
  // `ids`: the tasks whose status the step wrote, so one left alone (already dismissed) is neither named nor counted
  const status = changes.find((c) => c.field === 'status' && c.action === 'set');
  if (!status || !ids.length || stepKind(set, ids) !== 'reminder') return null;
  const rest = changes.filter((c) => c !== status);
  const done =
    status.action === 'set' && status.value === 'done'
      ? completedLabel(set, ids, words.titleOf)
      : reopenedLabel(
          ids.map((id) => words.titleOf(id) ?? ''),
          'reminder',
        );
  return rest.length ? `${done} · ${dropChangesText(rest, words)}` : done;
}

/**
 * ADR 229: a step's label from what it wrote on `ids`, in these words, else `fallback` (the command's own, or its words
 * worked out from what the step found): worked out once the step ran, as `undoable` takes it. The words' schema is read before the step, as names don't change in one.
 */
export async function stepLabel(
  ctx: RunContext,
  ids: readonly string[],
  fallback: string | ((words: ToastWords) => string),
): Promise<(set: ChangeSet) => string> {
  const words = toastWordsFor(ctx.core.clock, await ctx.schema());
  return (set) => stepChangesText(set, ids, words) ?? (typeof fallback === 'string' ? fallback : fallback(words));
}

/** The value of `field` each of `ids` holds now, its own or passed down. */
async function heldNow(ctx: RunContext, ids: readonly string[], field: string): Promise<Map<string, unknown>> {
  const rows = await queryTasks(ctx.core, await ctx.schema(), { ids });
  return new Map(rows.map((r) => [r.id, r[field] ?? null]));
}

/**
 * ADR 229: a step that says what it changed on `ids` (`stepLabel`), and, when it changed nothing, `words.unchanged`
 * without Undo (decision 4: a drop that seems not to have taken).
 */
export async function sayingStep(
  ctx: RunContext,
  ids: readonly string[],
  words: { fallback: string; unchanged: string; held?: string | undefined },
  fn: (tx: Tx) => Promise<void>,
): Promise<void> {
  const toast = toastWordsFor(ctx.core.clock, await ctx.schema());
  const field = words.held;
  const before = field === undefined ? undefined : await heldNow(ctx, ids, field);
  let wrote = false;
  await undoable(
    ctx,
    async (set) => {
      wrote = set.forward.length > 0;
      const held =
        field === undefined || !before ? undefined : { field, before, after: await heldNow(ctx, ids, field) };
      return stepChangesText(set, ids, toast, held) ?? words.fallback;
    },
    fn,
  );
  if (!wrote) ctx.notify({ type: 'unchanged', message: words.unchanged });
}
