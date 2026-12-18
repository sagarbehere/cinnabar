// ADR 250 decision 11: an agent never writes over what it can't read. (a) The account is newer: storage has set aside,
// or a newer build has added, synced data this version's schema doesn't know; the step runner then refuses every write,
// saying so in decision 11's words, and skips the repairs. (b) A step would touch a row holding a value this version's
// readers, reading strictly, don't know (`NEWER_VALUES`): the step is refused before it commits, nothing written.
import { isIsoDate, isKnownFilter, literalProblem, propertyTypeProblem } from '@cinnabar/filter';
import type { Row, SqlValue } from '@cinnabar/storage/adapter';
import { APP_DISPLAY_NAME } from '../app-info';
import { rowsWithIds } from '../chunks';
import { isInstant } from '../clock';
import type { DeepReadonly } from '../commit-hook';
import type { CoreContext } from '../context';
import { knownRules } from '../drop-rules';
import { groupBy } from '../group-by';
import { knownGrouping } from '../grouping';
import { parsedJson } from '../json';
import { knownOptions } from '../query';
import { knownRecurrence, knownRepeatDone } from '../recurrence';
import { knownSort } from '../sorting';
import { knownStatus } from '../status';
import { knownKind } from '../task-kind';
import { knownValueShape } from '../task-values';
import type { ChangeSet } from '../tx';
import { knownChipsMode } from '../view-chips';
import { knownLayoutOpts } from '../view-counts';
import { hasViewJsonForm } from '../view-json';
import { knownHierarchyMode, knownLayout } from '../view-layout';

/** [AGENT-21] Decision 11's words: what a write refused by the version gate answers, newer data or a newer value. */
export const NEWER_DATA_TEXT = `Update me: this account has data from a newer ${APP_DISPLAY_NAME}.`;

/** Decision 11 (a): the `table.column`s of newer data the account holds, sorted; empty when it holds none. */
export const accountIsNewer = (ctx: Pick<CoreContext, 'storage'>): Promise<readonly string[]> =>
  ctx.storage.newerData();

/** A stored value's test: true when this version's reader, reading strictly, doesn't know its form. */
type Unreadable = (stored: SqlValue) => boolean;

/** A column whose absence (SQL NULL) reads, as an older row lacks it: only its present values are tested. */
const present =
  (known: (v: SqlValue) => boolean): Unreadable =>
  (v) =>
    v !== null && !known(v);
/** A JSON column: its text parsed first (text that isn't JSON is damaged, refused the same), then the form tested. */
const json =
  (known: (v: unknown) => boolean): Unreadable =>
  (v) => {
    if (v === null) return false;
    const read = typeof v === 'string' ? parsedJson(v) : null;
    return !read || !known(read.value);
  };
const date = present(isIsoDate);
const time = present((v) => literalProblem('time', v) === null);
const instant = present(isInstant);

/**
 * Decision 11 (b): each stored column a step can touch whose newer form this version could misread, with its owner's
 * strict reading. A value of a known form in the wrong place (a filter naming a deleted property, a value of a property's
 * old type, an instant that doesn't fit, a zone this device doesn't know) reads, as "needs repair" or by a repair.
 */
export const NEWER_VALUES: Readonly<Record<string, Unreadable>> = {
  'task.status': (v) => !knownStatus(v),
  'task.kind': (v) => !knownKind(v),
  'task.do_date': date,
  'task.due_date': date,
  'task.deadline': date,
  'task.repeat_date': date,
  'task.do_time': time,
  'task.due_time': time,
  'task.deadline_time': time,
  'task.due_at': instant,
  'task.deadline_at': instant,
  'task.completed_at': instant,
  'task.deleted_at': instant,
  'task.recurrence': (v) => !knownRecurrence(v),
  'task.repeat_done': (v) => !knownRepeatDone(v),
  'task_prop.value': (v) => !knownValueShape(v),
  // no version writes a choice's row without its option, nor a property without its type: absent is damage
  // arch-exception(task-option-table): the catalogue names each synced column as stored; it reads no task's options
  'task_option.option_id': (v) => typeof v !== 'string' || v === '',
  'property_def.type': (v) => propertyTypeProblem(v) !== null,
  'property_def.options': (v) => !knownOptions(v),
  'view.filter': json(isKnownFilter),
  'view.sort': json(knownSort),
  'view.group_by': json(knownGrouping),
  'view.chip_props': json((v) => hasViewJsonForm('chip_props', v)),
  'view.drop_rules': json(knownRules),
  'view.layout_opts': json(knownLayoutOpts),
  'view.layout': (v) => !knownLayout(v),
  'view.hierarchy_mode': (v) => !knownHierarchyMode(v),
  'view.chips': (v) => !knownChipsMode(v),
};

/** A value the agent can't read, in a row a step touches. */
export interface NewerValue {
  table: string;
  id: string;
  column: string;
}

/**
 * Decision 11 (b): the values this version can't read in the rows `set` touches, as stored before it (each row's
 * `original`; a row the step remembers as new is read from storage too, which holds it where a read ahead kept only live
 * rows), and in the properties whose values it touches (a value cleared isn't checked against its type, so a newer type
 * would go unseen).
 */
export async function newerValuesIn(
  ctx: Pick<CoreContext, 'storage'>,
  set: DeepReadonly<ChangeSet>,
): Promise<NewerValue[]> {
  const rows = new Map<string, { table: string; row: DeepReadonly<Row> }>();
  const add = (table: string, row: DeepReadonly<Row>) => rows.set(`${table}:${String(row.id)}`, { table, row });
  for (const r of set.rows) if (!r.created) add(r.table, { ...r.original, id: r.id });
  const created = groupBy(
    set.rows.filter((r) => r.created),
    (r) => r.table,
    (r) => r.id,
  );
  for (const [table, ids] of created) for (const row of await rowsWithIds(ctx, table, ids)) add(table, row);
  const properties = [...rows.values()]
    // arch-exception(task-option-table): which touched rows hold a property's values, to read their property; no option list
    .filter(({ table }) => table === 'task_prop' || table === 'task_option')
    .map(({ row }) => String(row.property_id));
  for (const row of await rowsWithIds(ctx, 'property_def', [...new Set(properties)])) add('property_def', row);
  return [...rows.values()].flatMap(({ table, row }) =>
    Object.entries(row).flatMap(([column, v]) =>
      NEWER_VALUES[`${table}.${column}`]?.(v as SqlValue) ? [{ table, id: String(row.id), column }] : [],
    ),
  );
}
