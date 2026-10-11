// [CMD-44] [UI-70] Editing a task in its row (ADR 075, move 1): one rule for what Enter saves. The
// row's summary shows `previewRowEdit`, and `editTaskInRowTx` writes what it gives, so the two can't differ.
import { DATE_FIELDS, FLAG_FIELDS, type TaskRow } from '@cinnabar/filter';
import { CoreError, type CoreContext } from './context';
import { getTask, type Schema } from './query';
import type { QuickValues } from './quick-entry';
import { setFlagTx, setPropertyTx, setTagsTx, updateTaskTx, type TaskPatch } from './tasks';
import type { Tx } from './tx';

/** [CMD-44] What the row editor saves: the title, the typed fields, and the fields whose tints were removed. */
export interface RowEdit {
  title: string;
  values?: QuickValues | undefined;
  clear?: {
    /** Tags removed. */
    tags?: readonly string[] | undefined;
    /** `do_date`, `due_date`, `deadline`, `inbox`, `someday`, or a property's key. */
    fields?: readonly string[] | undefined;
  } | undefined;
}

export interface RowEditPreview {
  /** The task's own fields after Enter. */
  values: QuickValues;
  /** The own fields a typed value replaces (never tags or a multi-select, whose values add up). */
  replaced: ReadonlySet<string>;
}

const isSet = (v: unknown) => v !== null && v !== undefined && v !== '' && !(Array.isArray(v) && v.length === 0);

/** The task's own values (not inherited) as quick entry writes them; a flag only when it is on. */
export function ownValues(task: TaskRow, schema: Schema): QuickValues {
  const own: QuickValues = { tags: [...((task.tags as string[] | undefined) ?? [])], props: {} };
  for (const f of DATE_FIELDS) {
    const d = task[`${f}__own`];
    if (typeof d === 'string' && d) own[f] = d;
  }
  for (const f of FLAG_FIELDS) if (task[`${f}__own`] === true) own[f] = true;
  for (const p of schema.properties) {
    const v = task[`${p.key}__own`]; // decoded by decodeTaskRow (R-10)
    if (isSet(v)) own.props[p.key] = v;
  }
  return own;
}

type Edit = Pick<RowEdit, 'values' | 'clear'>;

/** Dates and flags: a typed value replaces the own one; a flag is typed or owned only as on. */
function previewBuiltins(own: QuickValues, typed: QuickValues, cleared: ReadonlySet<string>, out: RowEditPreview & { replaced: Set<string> }) {
  for (const f of DATE_FIELDS) {
    const had = cleared.has(f) ? undefined : own[f];
    const next = typed[f] || had;
    if (next) out.values[f] = next;
    if (typed[f] && had) out.replaced.add(f);
  }
  for (const f of FLAG_FIELDS) {
    const had = cleared.has(f) ? undefined : own[f];
    if (typed[f] || had) out.values[f] = true;
    if (typed[f] && had) out.replaced.add(f);
  }
}

/** Properties: a typed value replaces the own one, typed multi-select options are added to it. */
function previewProps(own: QuickValues, typed: QuickValues, cleared: ReadonlySet<string>, out: RowEditPreview & { replaced: Set<string> }) {
  for (const key of new Set([...Object.keys(own.props), ...Object.keys(typed.props)])) {
    const had = cleared.has(key) ? undefined : own.props[key];
    const next = typed.props[key];
    if (next === undefined) {
      if (had !== undefined) out.values.props[key] = had;
    } else if (Array.isArray(next)) {
      out.values.props[key] = Array.isArray(had) ? [...new Set([...(had as unknown[]), ...next])] : next;
    } else {
      out.values.props[key] = next;
      if (had !== undefined) out.replaced.add(key);
    }
  }
}

/**
 * [CMD-44] [UI-70] The task's own fields after a row edit: removed ones go, a typed value replaces its
 * field, typed tags and multi-select options are added to the task's own.
 */
export function previewRowEdit(own: QuickValues, edit: Edit): RowEditPreview {
  const typed = edit.values ?? { tags: [], props: {} };
  const cleared = new Set(edit.clear?.fields ?? []);
  const dropped = new Set(edit.clear?.tags ?? []);
  const out = { values: { tags: own.tags.filter((t) => !dropped.has(t)), props: {} } as QuickValues, replaced: new Set<string>() };
  for (const tag of typed.tags) if (!out.values.tags.includes(tag)) out.values.tags.push(tag);
  previewBuiltins(own, typed, cleared, out);
  previewProps(own, typed, cleared, out);
  return out;
}

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

/** A flag's write: on when the edit has it, null when its tint was removed and the task holds an own value (on or off), else none. */
function flagWrite(stored: unknown, on: boolean, removed: boolean): true | null | undefined {
  if (on) return stored === true ? undefined : true;
  return removed && stored !== null ? null : undefined;
}

/**
 * [CMD-44] Saves an edit made in the row: what `previewRowEdit` gives, writing only the fields that
 * change. A removed flag inherits again: an own "off", which `ownValues` doesn't list, is cleared too.
 */
export async function editTaskInRowTx(tx: Tx, ctx: CoreContext, schema: Schema, edit: RowEdit & { id: string }): Promise<void> {
  const { id } = edit;
  const task = await getTask(ctx, schema, id);
  if (!task) throw new CoreError('That task doesn’t exist.');
  const own = ownValues(task, schema);
  const next = previewRowEdit(own, edit).values;
  const cleared = new Set(edit.clear?.fields ?? []);
  const patch: TaskPatch = { title: edit.title };
  for (const f of DATE_FIELDS) if (!same(own[f], next[f])) patch[f] = next[f] ?? null;
  await updateTaskTx(tx, ctx, id, patch);
  for (const f of FLAG_FIELDS) {
    const write = flagWrite(task[`${f}__own`], !!next[f], cleared.has(f));
    if (write !== undefined) await setFlagTx(tx, ctx, id, f, write);
  }
  if (!same([...own.tags].sort(), [...next.tags].sort())) await setTagsTx(tx, ctx, id, next.tags);
  for (const p of schema.properties) {
    if (!same(own.props[p.key], next.props[p.key])) await setPropertyTx(tx, ctx, schema, id, p.key, next.props[p.key] ?? null);
  }
}
