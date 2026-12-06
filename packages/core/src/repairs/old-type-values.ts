// [DATA-41] A value of a property's old type, written by a device that hadn't yet seen the type change
// (ADR 088 decision 1): finished as the type change would have finished it.
import { formatBoxList, formatNumber, formatYesNo, literalProblem, ordinal } from '@cinnabar/filter';
import type { CoreContext } from '../context';
import { notDeleted } from '../lifecycle';
import { parsedJson } from '../json';
import { knownValueShape } from '../task-values';
import { loadProperties, type PropertyDef } from '../query';
import { writeInForm } from '../operations/properties';
import { optionLists } from '../task-options';
import { inTx, type Tx } from '../tx';
import { plural } from '../plural';
import { formatValue, parseValue } from '../values';
import { dateValueGroup, timedValueProblem } from '../date-group';

/** One task's value that didn't fit its property's type, and what became of it. */
export interface OldTypeRepair {
  task: string;
  property: string;
  /** Converted to the property's type, or set aside in `orphaned` ([PROP-10]). */
  outcome: 'converted' | 'set aside';
}

/** A stored value as it was read: from the task's `task_prop` row, or its multi-select rows. */
interface Late {
  task: string;
  value: unknown;
}

const label = (p: PropertyDef, v: unknown) => p.options.find((o) => o.id === v)?.label;

/**
 * Whether a stored value already is one of `p`'s type. For a select or a multi-select, any string is: an
 * option id, or one this device doesn't know, which stays as it is (ADR 087 decision 5), unless it is
 * one of the options' labels, written by a text property before the change. For any other type, one of
 * the property's option ids isn't (a select's value written before the change; the type change keeps
 * the options on the property).
 */
function fits(p: PropertyDef, v: unknown): boolean {
  if (p.type === 'date' && timedValueProblem(v) === null) return true; // [PROP-27] a date with a time
  const one = (x: unknown) =>
    p.type === 'select' || p.type === 'multi_select'
      ? typeof x === 'string' &&
        (label(p, x) !== undefined || parseValue({ type: 'select', options: p.options }, x) === undefined)
      : literalProblem(p.type, x, p.options) === null && label(p, x) === undefined;
  return p.type === 'multi_select' ? Array.isArray(v) && v.every(one) : !Array.isArray(v) && one(v);
}

/** [PROP-15] A late value's text form, read from its shape (its old type is unknown): options by label, yes/no as words. */
function textForm(p: PropertyDef, v: unknown): string | undefined {
  if (typeof v === 'string') return label(p, v) ?? v;
  if (typeof v === 'number') return formatNumber(v);
  if (typeof v === 'boolean') return formatYesNo(v);
  if (dateValueGroup(v).date !== null) return formatValue({ type: 'date' }, v, 'edit') ?? undefined; // [PROP-27] `YYYY-MM-DD HH:MM`, as set (D124)
  if (Array.isArray(v)) {
    const parts = v.map((x) => textForm(p, x));
    return parts.every((x) => x !== undefined) ? formatBoxList(parts) : undefined; // as the type change writes it (B-121, review F2 of cfd06fb)
  }
  return undefined;
}

/**
 * The value in `p`'s type, or undefined when its text form doesn't read as one that fits (so a repair
 * never writes a value the next pass would find again).
 */
function converted(p: PropertyDef, v: unknown): unknown {
  // A list of option ids in a multi-select's `task_prop` row is its value in the wrong form: rows as it is, unknown options too (ADR 087 decision 5).
  if (p.type === 'multi_select' && Array.isArray(v) && v.every((x) => typeof x === 'string')) return v;
  const text = textForm(p, v);
  if (text === undefined || text === '') return undefined;
  // [PROP-27] D125: no zone, so a date with a time in text is set aside alike on every device (each would read it in its own zone)
  const value = parseValue(p, text);
  return value === undefined || (Array.isArray(value) && value.length === 0) || !fits(p, value) ? undefined : value;
}

/** Writes a late value in `p`'s form, converted or set aside (`writeInForm`, as the type change writes). */
async function finish(tx: Tx, ctx: CoreContext, p: PropertyDef, late: Late): Promise<OldTypeRepair> {
  const next = converted(p, late.value);
  await writeInForm(tx, ctx, { taskId: late.task, propertyId: p.id, type: p.type, next, original: late.value });
  return { task: late.task, property: p.key, outcome: next === undefined ? 'set aside' : 'converted' };
}

/**
 * The values of `p` that don't fit its type, in task id order: `task_prop` values, and the rows of a
 * type that has none. It reads the stored forms, not what a task shows (`storedValues`): a late value in
 * `task_prop` must be found even where rows hide it (a select's option written into a multi-select task
 * that already had rows from the type change).
 */
async function lateValues(ctx: CoreContext, p: PropertyDef): Promise<Late[]> {
  const rows = await ctx.storage.query<{ task_id: string; value: string }>({
    sql: `SELECT task_id, value FROM task_prop WHERE property_id = ? AND ${notDeleted()} AND value IS NOT NULL ORDER BY task_id`,
    params: [p.id],
  });
  const stored = rows.flatMap((r) => {
    // [DATA-15] one that isn't JSON is no old type's value (ADR 124 decision 5), nor is one of a shape no reader of this
    // version takes, newer or damaged: left as it is, reading as no value of its own (ADR 251)
    const read = knownValueShape(r.value) ? parsedJson(r.value) : null;
    return read ? [{ task: r.task_id, value: read.value }] : [];
  });
  // [DATA-40] A multi-select's value is its rows, so anything in its `task_prop` row is in the wrong form.
  const late = p.type === 'multi_select' ? stored : stored.filter((r) => !fits(p, r.value));
  if (p.type !== 'multi_select') for (const [task, value] of await optionLists(ctx, p)) late.push({ task, value });
  return late.sort((a, b) => ordinal(a.task, b.task));
}

/**
 * [DATA-41] Each value a task holds of a property's old type is converted as the type change converts
 * ([PROP-15]: through its text form, read as the property's type), or set aside when it doesn't read
 * ([PROP-10]). By property, then task id; one transaction; not undoable; no toast.
 */
export async function repairOldTypeValues(ctx: CoreContext): Promise<OldTypeRepair[]> {
  // Every live property, flagged keys too; a duplicate key's twin waits for `repairDuplicateKeys`, earlier in the pass.
  const found: [PropertyDef, Late][] = [];
  for (const p of (await loadProperties(ctx)).sort((a, b) => ordinal(a.id, b.id)))
    for (const late of await lateValues(ctx, p)) found.push([p, late]);
  if (!found.length) return [];
  const repairs: OldTypeRepair[] = [];
  await inTx(ctx, async (tx) => {
    for (const [p, late] of found) repairs.push(await finish(tx, ctx, p, late));
  });
  ctx.logger.warn(`Finished ${plural(repairs.length, 'value', 'values')} of an old property type.`, repairs);
  return repairs;
}
