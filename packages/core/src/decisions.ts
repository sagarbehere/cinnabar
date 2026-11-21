// A decision about a task (ADR 216): giving it a do date, adding a tag, setting Someday, or moving it onto a view. One
// function decides what else such a change writes (`decisionChanges`): the task out of the Inbox, and a do date and
// Someday never set one by itself over the other. Each operation that decides applies it where it is written: a drop's and
// a new task's plans ask it directly, so a drop's toast lists what it writes; an edit's and a tag's writers record what they
// changed (`Tx.decide`), and the step's end writes what it decides for every task recorded, once. Imports, done copies, a
// series moving forward, repairs and a tag renamed or merged decide nothing ([DATA-65]).
import { applyChanges, FLAG_FIELDS, invertFilter, isIsoDate, ownColumn, type Change, type Filter, type FlagField, type TaskRow } from '@cinnabar/filter';
import type { Row, SqlValue } from '@cinnabar/storage/adapter';
import type { CoreContext } from './context';
import { editedGroups } from './date-group';
import { inheritedValuesOf } from './move-flags';
import type { Schema } from './query';
import { inheritedFields } from './settings';
import type { Tx } from './tx';

/** What a task holds, as the rule reads it: its effective Inbox and Someday ([DATA-31]), and whether it has a do date of its own. */
export interface Held {
  inbox: boolean;
  someday: boolean;
  dated: boolean;
}

const DO_DATE = 'do_date' as const;

/** The fields the rule may write: the yes/no ones and the do date; an action that asks for one itself keeps it as asked ([DATA-63], ADR 216's amendment). */
export type DecidedField = FlagField | typeof DO_DATE;

/** [DATA-63] The fields the rule may write: what a plan that applied it itself (a drop's, a row edit's) records for the step's end as settled. */
export const DECIDED_FIELDS: readonly DecidedField[] = [...FLAG_FIELDS, DO_DATE];

const givesDoDate = (c: Change): boolean => c.field === 'do_date' && c.action === 'set' && c.value !== null;
const setsSomeday = (c: Change): boolean => c.field === 'someday' && c.action === 'set' && c.value === true;
const addsTag = (c: Change): boolean => c.field === 'tags' && c.action === 'add';

/**
 * [DATA-63] [DATA-64] What else an action writes to a task, from what it `changes` and what the task `held` (as the action
 * leaves it, but for these writes): its own Inbox set to no when it is in the Inbox and the action gives it a do date, adds
 * a tag, sets Someday or `moved` it onto a view ([DROP-05]); its own Someday set to no when the action gives it a do date
 * alone; its own do date cleared when the action sets Someday alone. A field the action `asked` for stays as asked; an
 * action setting both Someday and a do date keeps both.
 */
export function decisionChanges(held: Held, changes: readonly Change[], o: { moved?: boolean; asked?: Iterable<string> } = {}): Change[] {
  const asked = new Set(o.asked ?? []);
  const dated = changes.some(givesDoDate);
  const parked = changes.some(setsSomeday);
  const decides = o.moved === true || dated || parked || changes.some(addsTag);
  const wants: [boolean, DecidedField, Change][] = [
    [decides && held.inbox, 'inbox', { field: 'inbox', action: 'set', value: false }],
    [dated && !parked && held.someday, 'someday', { field: 'someday', action: 'set', value: false }],
    [parked && !dated && held.dated, DO_DATE, { field: DO_DATE, action: 'clear' }],
  ];
  return wants.flatMap(([due, field, change]) => (due && !asked.has(field) ? [change] : []));
}

/**
 * [DATA-63] [DROP-05] What the decision makes of a view's rules (`changes`) on `row` (from `tasks_v`), as their writes leave
 * it: its Inbox and Someday after them (a view's own `inbox → yes` is a default, which yields), and its own do date. A drop
 * and *Move to…* pass `moved` and what the view's filter `asked` for (`requiredOf`).
 */
export function ruleDecisions(schema: Schema, row: TaskRow, changes: readonly Change[], o: { moved?: boolean; asked?: Iterable<string> } = {}): Change[] {
  const after = applyChanges(row, changes, schema.invert);
  const date = changes.find((c) => c.field === DO_DATE);
  const dated = date ? date.action === 'set' : typeof row[ownColumn(DO_DATE)] === 'string';
  const held = { inbox: after.inbox === true, someday: after.someday === true, dated };
  return decisionChanges(held, changes, o);
}

/** `changes` with the rule's own over any of theirs for the same field: a view's default (All tasks' `inbox → yes`) yields. */
export function withDecisions(changes: readonly Change[], extra: readonly Change[]): Change[] {
  const decided = new Set(extra.map((c) => c.field));
  return [...changes.filter((c) => !decided.has(c.field)), ...extra];
}

/**
 * [DATA-63] The fields a view's filter requires of a task, which a drop, *Move to…* or a new task there asks for itself (ADR
 * 216's amendment): what the inverter sets on `row` with them taken away (the Inbox and `inbox & #work` set `inbox`; a view
 * requiring Someday and a date, both). None for a filter it can't invert: a raw SQL one, or an `any` ([INV-14]).
 */
export function requiredOf(schema: Schema, filter: Filter, row: TaskRow): DecidedField[] {
  const inverted = invertFilter(filter, { ...row, inbox: false, someday: false, do_date: null }, schema.invert);
  if (!inverted.ok) return [];
  const set = (f: DecidedField) => inverted.changes.some((c) => c.field === f && c.action === 'set' && c.value !== false && c.value !== null);
  return DECIDED_FIELDS.filter(set);
}

/** A yes/no column's change as a write gives it (1, 0, or null to inherit again). */
const flagChange = (field: string, v: SqlValue): Change => (v === null ? { field, action: 'clear' } : { field, action: 'set', value: v === 1 });

/**
 * [DATA-63] What a write of a task's own columns (`values`, as stored) changes, for the rule: the Inbox and Someday it
 * names, and its do date. A do date counts only when it differs from the stored `row`: a date written again decides nothing.
 */
export function writtenChanges(row: Row, values: Row): Change[] {
  const out: Change[] = [];
  for (const f of FLAG_FIELDS) if (f in values) out.push(flagChange(f, values[f] ?? null));
  if ('do_date' in values) {
    const v = values.do_date ?? null;
    if (v === null) out.push({ field: 'do_date', action: 'clear' });
    else if (v !== row.do_date) out.push({ field: 'do_date', action: 'set', value: v });
  }
  return out;
}

/**
 * [DATA-63] What each of `ids` holds as stored before the step: its effective Inbox and Someday, as `tasks_v` reads them
 * (inherited when that field's inheritance is on), and whether it has a do date of its own. One walk up per `IN_CHUNK`.
 */
async function heldOf(ctx: CoreContext, ids: readonly string[]): Promise<Map<string, Held>> {
  const inherited = new Set<string>(await inheritedFields(ctx));
  const own = (column: string) => `CASE WHEN up.depth = 0 THEN t.${column} END`;
  const flag = (f: FlagField) => (inherited.has(f) ? `t.${f}` : own(f));
  const values = await inheritedValuesOf(ctx, ids, [flag('inbox'), flag('someday'), own('do_date')]);
  return new Map(ids.map((id) => {
    const [inbox, someday, date] = values.get(id) ?? [];
    return [id, { inbox: inbox === 1, someday: someday === 1, dated: typeof date === 'string' && isIsoDate(date) }];
  }));
}

/** The columns the rule's changes write on a task: Inbox and Someday no, the do date cleared with its time ([DATA-46]). */
function columnsOf(extra: readonly Change[], ctx: CoreContext): Row {
  const out: Row = {};
  for (const c of extra) {
    if (c.field === 'do_date') Object.assign(out, editedGroups({ do_date: null }, null, ctx.clock));
    else out[c.field] = 0;
  }
  return out;
}

/**
 * [DATA-63] [DATA-64] The step's end: for every task whose changes the step recorded (`Tx.decide`), what `decisionChanges`
 * makes of them, from what it held as stored, written to its own columns in the same step, signed as the step is. A task
 * the step created was decided when it was planned (`planNewTask`); a column the step wrote itself (a field set with the
 * decision, a move's [TREE-15], a drop's plan) stays as written, so nothing is written twice (ADR 157).
 */
export async function writeDecisionsTx(tx: Tx, ctx: CoreContext): Promise<void> {
  const decided = [...tx.deciding].filter(([id, d]) => !tx.writtenRow('task', id)?.created && d.changes.some((c) => givesDoDate(c) || setsSomeday(c) || addsTag(c)));
  if (!decided.length) return;
  const held = await heldOf(ctx, decided.map(([id]) => id));
  for (const [id, { changes, asked }] of decided) {
    const written = tx.writtenRow('task', id)?.values ?? {};
    const extra = decisionChanges(held.get(id) as Held, changes, { asked }).filter((c) => !(c.field in written));
    if (extra.length) await tx.update('task', id, columnsOf(extra, ctx));
  }
}
