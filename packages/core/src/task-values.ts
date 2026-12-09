// A task's own values of custom properties ([DATA-20]): checked against the property's type, and written
// one row per task and property, or a multi-select's options as rows.
import { isIsoDate, isLiteral, literalProblem } from '@cinnabar/filter';
import type { SqlValue } from '@cinnabar/storage/adapter';
import { CoreError, type CoreContext } from './context';
import { readAheadTx } from './chunks';
import type { Clock } from './clock';
import { DATE_VALUE_KEYS, editedDateValue, isDateEditValue, timedValueProblem, type DateEditValue } from './date-group';
import { taskPropId } from './ids';
import { parsedJson } from './json';
import { isLiveRow, revived } from './lifecycle';
import { liveRowsAheadTx } from './live-tasks';
import type { PropertyDef } from './query';
import { optionRowsOf, readPropertyRowsTx, writeOptionRows, type PropertyRows } from './task-options';
import { signIfChanged } from './task-tags';
import type { Tx } from './tx';

/**
 * What a value of `p` needs, or null when it is one ([FILT-17], [DATA-12]: one rule per type, shared with
 * filters through `literalProblem`; a multi-select is a list of them). Every write asks it, and an import
 * of every value in the file ([EXP-09]).
 */
export function valueProblem(p: Pick<PropertyDef, 'name' | 'type' | 'options'>, value: unknown): string | null {
  const multi = p.type === 'multi_select';
  if (multi && !Array.isArray(value)) return `${p.name} needs a list of its options.`;
  const timed = p.type === 'date' ? timedValueProblem(value) : undefined; // [PROP-27] a date with a time
  if (timed !== undefined) return timed === null ? null : `${p.name} needs ${timed}.`;
  const problem = (multi ? (value as unknown[]) : [value])
    .map((v) => literalProblem(p.type, v, p.options))
    .find((x) => x !== null);
  return problem ? `${p.name} needs ${problem}.` : null;
}

/**
 * ADR 250 decision 11, ADR 251: whether a property's stored value (`task_prop.value`, JSON text) has a shape some type's
 * reader takes: none (SQL NULL); text, a number, a yes/no, a list of option ids; or [PROP-27]'s date with a time, whole
 * (its date, time and zone, `timedValueProblem`) and with no key beyond its writer's (`dateValue` rebuilds it without
 * any other). JSON's own `null` is no value's form. Whether it fits its property's type is another
 * question ([DATA-41]): a value of an old type is a known shape.
 */
export function knownValueShape(stored: unknown): boolean {
  if (stored === null) return true;
  const read = typeof stored === 'string' ? parsedJson(stored) : null;
  return read !== null && knownShape(read.value);
}

/** `knownValueShape` of a value already decoded from its JSON. */
export function knownShape(v: unknown): boolean {
  if (isLiteral(v)) return true;
  if (Array.isArray(v)) return v.every((x) => typeof x === 'string');
  if (typeof v !== 'object' || v === null) return false;
  return (
    timedValueProblem(v) === null && Object.keys(v).every((k) => (DATE_VALUE_KEYS as readonly string[]).includes(k))
  );
}

function encodePropertyValue(p: PropertyDef, value: unknown): SqlValue {
  if (value === null || value === undefined) return null;
  const problem = valueProblem(p, value);
  if (problem) throw new CoreError(problem);
  return JSON.stringify(value);
}

/** [DATA-20]–[DATA-22] [DATA-40] A task's own value of the property, checked against its type; by the property itself (ADR 125 decision 5). */
export async function setPropertyValueTx(
  tx: Tx,
  ctx: CoreContext,
  w: { property: PropertyDef; taskId: string; value: unknown; touch?: boolean; read?: PropertyRows | undefined },
): Promise<void> {
  const { property: p, taskId } = w;
  const own = isDateEdit(p, w.value) ? await ownValueTx(tx, ctx, { property: p, taskId }) : undefined;
  const { value: encoded, options: rows } = propertyWrite(p, w.value, own, ctx.clock);
  const before = tx.writes;
  if (rows)
    await writeOptionRows(tx, ctx, { taskId, propertyId: p.id, options: rows, read: w.read }); // `read`: a step over many tasks (B-98)
  else
    await tx.upsert('task_prop', taskPropId(ctx, taskId, p.id), {
      task_id: taskId,
      property_id: p.id,
      value: encoded,
      ...revived('task_prop'),
    });
  if (w.touch !== false) await signIfChanged(tx, taskId, before);
}

/** [PROP-27] D123: a value that edits a date property's date (a date alone, as a pick, a rule or a drop sets it, or an edit). */
const isDateEdit = (p: PropertyDef, value: unknown): value is string | DateEditValue =>
  p.type === 'date' && (typeof value === 'string' || isDateEditValue(value));

/**
 * [DATA-20]–[DATA-22] [DATA-40] [DROP-13] A value of property `p` in the form it is stored in: its JSON (null: none), checked
 * against the type, or a multi-select's options as rows (ADR 087); [PROP-27] D123 a date edit made into the value from the
 * task's own (`own`, as read): a date alone keeps its time and zone. Every writer of a value asks it, and a drop's copy (D135).
 */
export function propertyWrite(
  p: PropertyDef,
  value: unknown,
  own: unknown,
  clock: Pick<Clock, 'today' | 'timeZone'>,
): { value: SqlValue; options: readonly string[] | null } {
  const v = writtenValue(p, value, own, clock);
  return { value: encodePropertyValue(p, v), options: optionRowsOf(p.type, v) };
}

/**
 * [PROP-27] The value of property `p` that writing `value` over the task's own (`own`, as read; none for a new task)
 * stores, decoded: a date edit made into the date's value, anything else as given. `propertyWrite` encodes it; a preview
 * of the write (the agent's answer, what a new task was read as) shows it.
 */
export function writtenValue(p: PropertyDef, value: unknown, own: unknown, clock: Pick<Clock, 'today' | 'timeZone'>) {
  return isDateEdit(p, value) && !(typeof value === 'string' && !isIsoDate(value)) // not a date: the write's check refuses it, as before
    ? editedDateValue(typeof value === 'string' ? { date: value } : value.dateEdit, own, clock)
    : value;
}

/** [PROP-27] D123: the task's own value of property `p` as read (this step's write of it first): what a date edit is made from. */
export async function ownValueTx(
  tx: Tx,
  ctx: CoreContext,
  w: { property: PropertyDef; taskId: string },
): Promise<unknown> {
  const id = taskPropId(ctx, w.taskId, w.property.id);
  const written = tx.writtenRow('task_prop', id)?.values;
  const row =
    written && 'value' in written
      ? written
      : (tx.storedAhead('task_prop', id) ??
        (await ctx.storage.query({ sql: 'SELECT * FROM task_prop WHERE id = ?', params: [id] }))[0]);
  const live = row !== undefined && (written === row || isLiveRow('task_prop', row));
  return live && typeof row.value === 'string' ? parsedJson(row.value)?.value : undefined;
}

/**
 * B-96: `setPropertyValueTx` on every live task of `ids`, the tasks' rows and the value's rows read together (B-98: a
 * multi-select's own rows too, as `readPropertyRowsTx` reads them); a task gone is refused before anything is written.
 */
export async function setPropertyValuesTx(
  tx: Tx,
  ctx: CoreContext,
  w: { property: PropertyDef; ids: readonly string[]; value: unknown },
): Promise<void> {
  const rows = await liveRowsAheadTx(tx, ctx, w.ids);
  const options = optionRowsOf(w.property.type, w.value);
  const read = options
    ? await readPropertyRowsTx(
        tx,
        ctx,
        w.property.id,
        rows.map((r) => ({ taskId: String(r.id), options })),
      )
    : undefined;
  if (!options)
    await readAheadTx(
      tx,
      ctx,
      'task_prop',
      rows.map((r) => taskPropId(ctx, String(r.id), w.property.id)),
    );
  for (const row of rows)
    await setPropertyValueTx(tx, ctx, { property: w.property, taskId: String(row.id), value: w.value, read });
}
