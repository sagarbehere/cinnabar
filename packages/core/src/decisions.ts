// A decision about a task (ADR 216): giving it a do date or changing it (by a repeat too), adding a tag, setting Someday,
// or moving it onto a view. One function decides what else such a change writes (`decisionChanges`): the task out of the
// Inbox, and a do date and Someday never set one by itself over the other. Each operation that decides applies it where it
// is written: a drop's and a new task's plans ask it directly, so a drop's toast lists what it writes; an edit's and a
// tag's writers record what they changed (`Tx.decide`), and the step's end writes what it decides for every task
// recorded, once. Imports, done copies, a series moving forward, repairs and a tag renamed or merged decide nothing
// ([DATA-65]). A view keeps what it asks for, by one check on the task as the action leaves it (`viewDecisions`): what deciding
// writes never takes a task out of the view it was put in; a raw SQL view, which can't be read on a task, keeps what its rules set.
import {
  applyChanges,
  evaluateFilter,
  FLAG_FIELDS,
  hasRawSql,
  isIsoDate,
  ownColumn,
  type Change,
  type Filter,
  type FlagField,
  type TaskRow,
} from '@cinnabar/filter';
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
export function decisionChanges(
  held: Held,
  changes: readonly Change[],
  o: { moved?: boolean; asked?: Iterable<string> } = {},
): Change[] {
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

/** A change that turns a field on: Inbox or Someday yes, a do date. */
const setsOn = (c: Change): boolean => c.action === 'set' && c.value !== false && c.value !== null;

/**
 * [DATA-63] Of the decision's changes (`extra`, the Inbox first, then Someday or the do date), those a view leaves to it:
 * one check, on `row` (the task as the action leaves it, typed values and the view's effective rules included, [DROP-03]):
 * a change isn't written when, with those kept before it, the task is in the view's `filter` without it and wouldn't be
 * with it. A raw SQL filter can't be read on a task: there the view asks for each field its rules (`rules`) turn on.
 */
export function viewDecisions(
  schema: Schema,
  filter: Filter,
  d: { row: TaskRow; extra: readonly Change[]; rules: readonly Change[] },
): Change[] {
  const { row, extra, rules } = d;
  if (hasRawSql(filter)) return extra.filter((c) => !rules.some((r) => r.field === c.field && setsOn(r)));
  const fits = (more: readonly Change[]) =>
    evaluateFilter(filter, applyChanges(row, more, schema.invert), schema.invert);
  const kept: Change[] = [];
  for (const c of extra) if (!fits(kept) || fits([...kept, c])) kept.push(c);
  return kept;
}

/**
 * [DATA-63] [DROP-05] A drop's or *Move to…*'s effective rules (`changes`) on `row` (from `tasks_v`) with what the decision a
 * move is makes of them: a task in the Inbox leaves it, a do date or Someday set alone takes the other away, but where the
 * view asks for the value (`viewDecisions`). A rule's own `inbox → yes` the view doesn't ask for is a default, which yields:
 * on a task that was in the Inbox before it, Inbox no is written instead; on one that wasn't, nothing is.
 */
export function decidedDrop(
  schema: Schema,
  filter: Filter,
  row: TaskRow,
  changes: readonly Change[],
): readonly Change[] {
  const after = applyChanges(row, changes, schema.invert);
  const before = applyChanges(
    row,
    changes.filter((c) => !(c.field === 'inbox' && setsOn(c))),
    schema.invert,
  );
  const date = changes.find((c) => c.field === DO_DATE);
  const dated = date ? date.action === 'set' : typeof row[ownColumn(DO_DATE)] === 'string';
  const deciding = decidingOf(changes, (f) => row[ownColumn(f)]); // [DATA-64]
  const extra = decisionChanges(
    { inbox: after.inbox === true, someday: after.someday === true, dated },
    deciding.changes,
    {
      moved: true,
      asked: deciding.asked,
    },
  );
  const kept = viewDecisions(schema, filter, { row: after, extra, rules: changes });
  if (!kept.length) return changes;
  const decided = new Set(kept.map((c) => c.field));
  return [
    ...changes.filter((c) => !decided.has(c.field)),
    ...kept.filter((c) => c.field !== 'inbox' || before.inbox === true),
  ];
}

/**
 * [DATA-63] A repeat set on a task (`stored`, its own columns) whose columns (`columns`, what setting it writes) give it a
 * do date or move the one it has: a do date given (ADR 216's amendment, points 5 and 6). A series moving forward isn't one.
 */
export const repeatDecision = (stored: Row, columns: Row): Change[] =>
  typeof columns.do_date === 'string' && columns.do_date !== stored.do_date
    ? [{ field: DO_DATE, action: 'set', value: columns.do_date }]
    : [];

/**
 * [DATA-63] What typed or given values ask for themselves (ADR 216's amendment): `/inbox` or the agent's `inbox: true`, and
 * `/someday`, kept beside a do date given with it ([DATA-64]).
 */
export const typedAsks = (
  typed: { inbox?: boolean | undefined; someday?: boolean | undefined } | undefined,
): DecidedField[] => [
  ...(typed?.inbox === true ? (['inbox'] as const) : []),
  ...(typed?.someday === true ? (['someday'] as const) : []),
];

/** A yes/no column's change as a write gives it (1, 0, or null to inherit again). */
const flagChange = (field: string, v: SqlValue): Change =>
  v === null ? { field, action: 'clear' } : { field, action: 'set', value: v === 1 };

/** A field's own value in one form whichever way it is read: a stored 1 or 0 as yes or no, nothing as null. */
const plain = (v: unknown): unknown => (v === 1 ? true : v === 0 ? false : (v ?? null));

/**
 * [DATA-64] Whether `c` sets or clears an Inbox, Someday or do date to what the task already holds as its own (`own`, the
 * field's own value, stored or decoded).
 */
function heldAsOwn(c: Change, own: (field: string) => unknown): boolean {
  if (!(DECIDED_FIELDS as readonly string[]).includes(c.field)) return false;
  if (c.action === 'clear') return plain(own(c.field)) === null;
  return c.action === 'set' && plain(own(c.field)) === plain(c.value);
}

/** An action's changes as the rule takes them: those that decide, and the fields it asks for though the task holds them. */
export interface Deciding {
  changes: Change[];
  asked: DecidedField[];
}

/**
 * [DATA-64] An action's `changes` against what the task holds as its own (`own`), on every path that decides: a value the
 * task already holds decides nothing, but the action still asks for a Someday or a do date it names, so one action naming
 * both keeps both, whichever the task held before.
 */
export function decidingOf(changes: readonly Change[], own: (field: string) => unknown): Deciding {
  const held = changes.filter((c) => heldAsOwn(c, own));
  return {
    changes: changes.filter((c) => !held.includes(c)),
    // Someday and a do date exclude each other, so a held one is still asked for; a held Inbox isn't: a view's rule
    // `inbox → yes` its filter doesn't need still yields to the decision a move is ([DROP-05])
    asked: held.filter((c) => c.field !== 'inbox' && setsOn(c)).map((c) => c.field as DecidedField),
  };
}

/**
 * [DATA-63] What a write of a task's own columns (`values`, as stored) decides, for the rule: the Inbox and Someday it
 * names, and its do date, against what the stored `row` holds (`decidingOf`).
 */
export function writtenChanges(row: Row, values: Row): Deciding {
  const named: Change[] = FLAG_FIELDS.filter((f) => f in values).map((f) => flagChange(f, values[f] ?? null));
  if ('do_date' in values) {
    const v = values.do_date ?? null;
    named.push(v === null ? { field: 'do_date', action: 'clear' } : { field: 'do_date', action: 'set', value: v });
  }
  return decidingOf(named, (f) => row[f]);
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
  return new Map(
    ids.map((id) => {
      const [inbox, someday, date] = values.get(id) ?? [];
      return [id, { inbox: inbox === 1, someday: someday === 1, dated: typeof date === 'string' && isIsoDate(date) }];
    }),
  );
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
  const decided = [...tx.deciding].filter(
    ([id, d]) =>
      !tx.writtenRow('task', id)?.created && d.changes.some((c) => givesDoDate(c) || setsSomeday(c) || addsTag(c)),
  );
  if (!decided.length) return;
  const held = await heldOf(
    ctx,
    decided.map(([id]) => id),
  );
  for (const [id, { changes, asked }] of decided) {
    const written = tx.writtenRow('task', id)?.values ?? {};
    const extra = decisionChanges(held.get(id) as Held, changes, { asked }).filter((c) => !(c.field in written));
    if (extra.length) await tx.update('task', id, columnsOf(extra, ctx));
  }
}
