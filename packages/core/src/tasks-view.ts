// tasks_v: the query-time projection filters compile against ([DATA-14]–[DATA-16], [TREE-08]).
// It's plain SQL (common table expressions), so every adapter can run it. Core owns it (ADR 059):
// it decides values (inheritance, depth, cycles); the storage's own columns come from `columns`.

import { FIT_AFTER_S, FIT_BEFORE_S } from './clock';
import {
  type DateField,
  type DateGroupColumns,
  type InheritableField,
  type PropId,
  type PropKey,
  DATE_FIELDS,
  DATE_GROUPS,
  followerOf,
  fromColumn,
  INHERITABLE_FIELDS,
  isDateField,
  isFlagField,
  ownColumn,
  parentColumn,
  parentFromColumn,
  propertyDateGroup,
  quoteIdent,
  quoteLiteral,
  rankColumn,
} from '@cinnabar/filter';
import type { StorageColumns } from '@cinnabar/storage/adapter';
import { notDeleted, taskIs } from './lifecycle';
import { inheritedFieldsOf } from './inherited-fields';
import { MAX_DEPTH, topLevel } from './tree';
import { readStatus, statusIs } from './status';
import { readKind } from './task-kind';
import { isCopySql } from './done-copy-read';

/** What the projection needs to know about a custom property. */
export interface PropertyColumn {
  id: PropId;
  key: PropKey;
  type: string;
  options?: readonly { id: string }[];
  /** [PROP-17] Inherited by subtasks. */
  inherited?: boolean;
}

const col = (i: number) => `e${i}`;
const src = (i: number) => `s${i}`;
/** [UI-44] ADR 151: a flag's value and source on the parent's row, carried beside it (none on a root). */
const pcol = (i: number) => `pe${i}`;
const psrc = (i: number) => `ps${i}`;
const extra = (vals: string[]) => (vals.length ? `, ${vals.join(', ')}` : '');

/** [DATA-15] [DATA-41] ADR 251: a scalar property's own value is a scalar JSON value (text, a number, a yes/no). */
const scalarSql = (v: string) => `json_type(${v}) IN ('text', 'integer', 'real', 'true', 'false')`;
/** [PROP-27] [DATA-41] ADR 251: a date property's own value is a date's text, or an object holding one. */
const datedSql = (v: string) => `(json_type(${v}) = 'text' OR json_type(${v}, '$.date') = 'text')`;

/**
 * [DATA-15] [DATA-41] The live `task_prop` row every SQL read of a property's own value on row `a` takes: JSON (ADR 124
 * decision 5), the lowest id's if a file left two (R-246), and only when its value has the shape `shaped` says the
 * property's type holds, so one of another shape (a newer version's, or damaged: ADR 251) reads as not set and an
 * inherited value shows through. Code reads them so in `storedValues`.
 */
const ownRow = (propertyId: PropId, a: string, column: 'id' | 'value', shaped: (v: string) => string) =>
  `(SELECT CASE WHEN ${shaped('v.value')} THEN v.${column} END FROM task_prop v WHERE v.task_id = ${a}.id AND v.property_id = ${quoteLiteral(propertyId)} AND ${notDeleted('v')} AND json_valid(v.value) ORDER BY v.id LIMIT 1)`;
/** [DATA-15] A scalar property's own stored value on row `a` (`ownRow`). */
export const storedScalarValue = (propertyId: PropId, a: string) => ownRow(propertyId, a, 'value', scalarSql);
/**
 * [DATA-43] A date field's or the do time's stored value on row `a`, only when it is one: a real date in `YYYY-MM-DD`
 * form (as `isIsoDate`, whose `Date.UTC` reads years before 0100 as 19xx), or `HH:MM`; else it reads as not set.
 */
const isStoredDateSql = (v: string) =>
  `${v} GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]' AND ${v} >= '0100' AND date(${v}) = ${v}`;
/** [DATA-45] A stored date column of row `a` as every reader reads it: the date, or NULL when it isn't one. */
export const storedDateSql = (column: string, a: string) =>
  `(CASE WHEN ${isStoredDateSql(`${a}.${column}`)} THEN ${a}.${column} END)`;
const isTimeSql = (v: string) => `${v} GLOB '[0-2][0-9]:[0-5][0-9]' AND ${v} < '24'`;

/** [DATA-50] Whether `v` holds an instant in `toISOString()`'s form, exactly, as core's `isInstant` reads it (a round trip; `strftime` keeps `T24:00`, hence the hour). */
const isInstantSql = (v: string): string =>
  `(typeof(${v}) = 'text' AND strftime('%Y-%m-%dT%H:%M:%fZ', ${v}) = ${v} AND substr(${v}, 12, 2) < '24')`;

/**
 * [DATA-43] R-459: a task's completion and deletion times, read only when they hold an instant (`isInstantSql`): a number
 * another device or client stored (Evolu keeps it as `12345.0`) reads as not set, so the compiled filter and the evaluator
 * agree on `completed < now` and the like. Every write stores `toISOString()`'s form. The creation time is a stamped
 * field, read as text by every reader ('' when it isn't, `decodeTaskRow`), and left as stored.
 */
export const TASK_TIMESTAMPS = ['completed_at', 'deleted_at'] as const;
const textTimestamp = (column: (typeof TASK_TIMESTAMPS)[number]) =>
  `(CASE WHEN ${isInstantSql(`t.${column}`)} THEN t.${column} END) AS ${column}`;

/**
 * [DATA-50] A fixed time's instant on row `a` (ADR 200 decision 54), as core's `isInstant` and `instantFits` read it: with its
 * date and time, a zone, exactly `toISOString()`'s form (a round trip; `strftime` keeps `T24:00`, hence the hour) and fitting:
 * from 14 hours before its date and time read as UTC to 12 after, in whole seconds.
 */
const storedInstantSql = (v: { date: string; time: string; zone: string; at: string }): string =>
  `(CASE WHEN ${isTimeSql(v.time)} AND typeof(${v.zone}) = 'text' AND ${v.zone} <> ''
     AND ${isInstantSql(v.at)}
     AND unixepoch(${v.at}) - unixepoch(${v.date} || ' ' || ${v.time}) BETWEEN -${FIT_BEFORE_S} AND ${FIT_AFTER_S} THEN ${v.at} END)`;

/** [PROP-27] A date property's value `v` (JSON text) as its date: the string, or a timed value's date (ADR 200 decision 56). */
const propertyDateSql = (v: string) =>
  `(CASE json_type(${v}) WHEN 'object' THEN (CASE json_type(${v}, '$.date') WHEN 'text' THEN json_extract(${v}, '$.date') END) WHEN 'text' THEN json_extract(${v}, '$') END)`;

/**
 * [PROP-27] [DATA-50] A date property's value `v` (JSON text) as its group (D122): its time, zone and instant, each only when the
 * value reads as a fixed time's group does (a real date, then decision 54's checks over `$.time`, `$.zone`, `$.at`); else none.
 */
function propertyGroupSql(v: string): { time: string; zone: string; at: string } {
  const x = (k: string) => `json_extract(${v}, '$.${k}')`;
  const at = `(CASE WHEN json_type(${v}) = 'object' AND ${isStoredDateSql(x('date'))} THEN ${storedInstantSql({ date: x('date'), time: x('time'), zone: x('zone'), at: x('at') })} END)`;
  const withIt = (k: string) => `(CASE WHEN ${at} IS NOT NULL THEN ${x(k)} END)`;
  return { time: withIt('time'), zone: withIt('zone'), at };
}

/** [DATA-45] A date's follower on row `a`, read only with its date: the do time, or a fixed time's instant. */
function storedFollower(f: DateField, a: string): string {
  const g: DateGroupColumns = DATE_GROUPS[f];
  const date = storedDateSql(f, a);
  if (!('at' in g)) return `(CASE WHEN ${date} IS NOT NULL AND ${isTimeSql(`${a}.${g.time}`)} THEN ${a}.${g.time} END)`;
  return `(CASE WHEN ${date} IS NOT NULL THEN ${storedInstantSql({ date: `${a}.${f}`, time: `${a}.${g.time}`, zone: `${a}.${g.zone}`, at: `${a}.${g.at}` })} END)`;
}
/** An inheritable built-in's own stored value on row `a`, as read ([DATA-43]). */
const ownBuiltin = (f: string, a: string) => (isDateField(f) ? storedDateSql(f, a) : `${a}.${f}`);

/** A `task_prop` value of `p` on row `a` (`ownRow`): a date property's when it holds a date (its reader takes both forms), another's a scalar. */
const propValue = (p: PropertyColumn, a: string) =>
  p.type === 'date' ? ownRow(p.id, a, 'value', datedSql) : storedScalarValue(p.id, a);

/**
 * [DATA-40] A multi-select's own value on row `a`: its live `task_option` rows as a JSON list in the
 * order of the property's options, else null (a value in its `task_prop` row is in the wrong form,
 * which `repairOldTypeValues` turns into rows, ADR 090).
 */
function optionList(p: PropertyColumn, a: string): string {
  const ranks = (p.options ?? []).map((o, i) => `WHEN ${quoteLiteral(o.id)} THEN ${i}`).join(' ');
  const order = ranks ? `CASE o.option_id ${ranks} ELSE ${p.options?.length ?? 0} END, o.option_id` : 'o.option_id';
  const rows = `(SELECT json_group_array(option_id) FROM (SELECT o.option_id FROM task_option o
      WHERE o.task_id = ${a}.id AND o.property_id = ${quoteLiteral(p.id)} AND ${notDeleted('o')} ORDER BY ${order}) HAVING count(*) > 0)`;
  return rows;
}

/** A property's own stored value on row `a`, as `tasks_v` reads it. */
const ownValue = (p: PropertyColumn, a: string) => (p.type === 'multi_select' ? optionList(p, a) : propValue(p, a));

/** A field whose effective value is carried down the tree walk, and how to read its own value on row `a`. */
interface Carried {
  name: string;
  own: (a: string) => string;
  /** [DATA-45] The index of the date this value follows down a branch: it comes from the same task as that date (ADR 200 decision 15). */
  follows?: number;
}

/**
 * [DATA-31] Effective values of inherited fields are carried down the tree walk: a task's own value
 * if set, else its parent's effective value. `s…` carries the id of the task it came from.
 */
function carriedFields(properties: readonly PropertyColumn[], inherited: readonly InheritableField[]): Carried[] {
  const fields = inheritedFieldsOf({ inherited, properties });
  const carried: Carried[] = [
    ...fields.builtin.map((f) => ({ name: f, own: (a: string) => ownBuiltin(f, a) })),
    ...fields.properties.map((p) => ({ name: p.key, own: (a: string) => ownValue(p, a) })),
  ];
  // A date's group inherits whole: its columns are carried beside it, never coalesced on their own.
  const followers = fields.builtin.flatMap((f) =>
    isDateField(f) ? groupColumnsOf(f).map((g) => ({ ...g, follows: carried.findIndex((c) => c.name === f) })) : [],
  );
  return [...carried, ...followers];
}

/** The values a walk carries: each field's effective value and source, and a flag's parent's (ADR 151). */
function carriedColumns(carried: readonly Carried[]) {
  const flags = carried.flatMap((c, i) => (isFlagField(c.name) ? [i] : []));
  return {
    flags,
    names: [...carried.flatMap((_, i) => [col(i), src(i)]), ...flags.flatMap((i) => [pcol(i), psrc(i)])],
  };
}

/** The recursive walk from each root: depth, root, ancestors (nearest first), and the carried values. */
function treeCte(carried: readonly Carried[]): string {
  const { flags, names } = carriedColumns(carried);
  const rootVals = [
    ...carried.flatMap((c) => [c.own('r'), `CASE WHEN ${c.own('r')} IS NOT NULL THEN r.id END`]),
    ...flags.flatMap(() => ['NULL', 'NULL']),
  ];
  const childVals = [
    ...carried.flatMap((c, i) =>
      c.follows !== undefined
        ? [`CASE WHEN ${carried[c.follows]!.own('c')} IS NOT NULL THEN ${c.own('c')} ELSE p.${col(i)} END`, 'NULL'] // its date's own, or the parent's with it
        : [
            `coalesce(${c.own('c')}, p.${col(i)})`,
            `CASE WHEN ${c.own('c')} IS NOT NULL THEN c.id ELSE p.${src(i)} END`,
          ],
    ),
    // [UI-44] What following the parent gives: the parent's carried value and its source.
    ...flags.flatMap((i) => [`p.${col(i)}`, `p.${src(i)}`]),
  ];
  return `
tree(id, root_id, depth, path, ancestor_ids${extra(names)}) AS (
  SELECT r.id, r.id, 0, '/' || r.id || '/', '[]'${extra(rootVals)}
    FROM task r
    WHERE ${taskIs('live', 'r')}
      AND ${topLevel('r')}
  UNION ALL
  SELECT c.id, p.root_id, p.depth + 1, p.path || c.id || '/',
         CASE WHEN p.ancestor_ids = '[]' THEN json_array(p.id) ELSE '[' || json_quote(p.id) || ',' || substr(p.ancestor_ids, 2) END${extra(childVals)}
    FROM tree p JOIN task c ON c.parent_id = p.id
    WHERE ${taskIs('live', 'c')} AND instr(p.path, '/' || c.id || '/') = 0 AND p.depth < ${MAX_DEPTH}
)`;
}

/**
 * B-51: the rows of `tree` for the tasks `targets` selects, walked up from each instead of down from every root, so
 * its cost is the targets' depth, not the account's size. A task's effective value is the first own value on the way
 * up, a flag's parent's the first from the parent up; a task whose walk meets a cycle, a task that isn't live, or
 * MAX_DEPTH before a top-level task gets no row, as the walk down never reaches it.
 */
function treeUpCte(carried: readonly Carried[], targets: string): string {
  const { flags, names } = carriedColumns(carried);
  const startVals = [
    ...carried.flatMap((c) => [c.own('t'), `CASE WHEN ${c.own('t')} IS NOT NULL THEN t.id END`]),
    ...flags.flatMap(() => ['NULL', 'NULL']),
  ];
  const stepVals = [
    ...carried.flatMap((c, i) =>
      c.follows !== undefined
        ? [`CASE WHEN u.${col(c.follows)} IS NOT NULL THEN u.${col(i)} ELSE ${c.own('a')} END`, 'NULL'] // from the row its date came from
        : [
            `coalesce(u.${col(i)}, ${c.own('a')})`,
            `CASE WHEN u.${col(i)} IS NULL AND ${c.own('a')} IS NOT NULL THEN a.id ELSE u.${src(i)} END`,
          ],
    ),
    // [UI-44] The parent's carried value: the same walk, from the parent up.
    ...flags.flatMap((i) => [
      `coalesce(u.${pcol(i)}, ${carried[i]!.own('a')})`,
      `CASE WHEN u.${pcol(i)} IS NULL AND ${carried[i]!.own('a')} IS NOT NULL THEN a.id ELSE u.${psrc(i)} END`,
    ]),
  ];
  return `
up(start, at, parent_id, depth, path, ancestor_ids${extra(names)}) AS (
  SELECT t.id, t.id, t.parent_id, 0, '/' || t.id || '/', '[]'${extra(startVals)}
    FROM task t
    WHERE ${taskIs('live', 't')} AND t.id IN (${targets})
  UNION ALL
  SELECT u.start, a.id, a.parent_id, u.depth + 1, u.path || a.id || '/',
         CASE WHEN u.ancestor_ids = '[]' THEN json_array(a.id) ELSE substr(u.ancestor_ids, 1, length(u.ancestor_ids) - 1) || ',' || json_quote(a.id) || ']' END${extra(stepVals)}
    FROM up u JOIN task a ON a.id = u.parent_id
    WHERE ${taskIs('live', 'a')} AND instr(u.path, '/' || a.id || '/') = 0 AND u.depth < ${MAX_DEPTH}
),
tree(id, root_id, depth, ancestor_ids${extra(names)}) AS (
  SELECT u.start, u.at, u.depth, u.ancestor_ids${extra(names.map((n) => `u.${n}`))}
    FROM up u JOIN task top ON top.id = u.at
    WHERE ${topLevel('top')}
)`;
}

/** Each inheritable built-in: effective value, own value (`__own`) and source (`__from`); a flag also its parent's (`__parent`, `__pfrom`). */
function builtinColumns(carriedIndex: ReadonlyMap<string, number>): string[] {
  return INHERITABLE_FIELDS.flatMap((f) => {
    const i = carriedIndex.get(f);
    const own = ownBuiltin(f, 't');
    const effective = i === undefined ? own : `coalesce(tr.${col(i)}, ${own})`;
    const from =
      i === undefined
        ? `CASE WHEN ${own} IS NOT NULL THEN t.id END`
        : `CASE WHEN ${own} IS NOT NULL THEN t.id ELSE tr.${src(i)} END`;
    // [UI-44] ADR 151: a flag's value as its parent gives it (no when not inherited, or a root's), and from where.
    const parent = !isFlagField(f)
      ? []
      : i === undefined
        ? [`0 AS ${parentColumn(f)}`, `NULL AS ${parentFromColumn(f)}`]
        : [`coalesce(tr.${pcol(i)}, 0) AS ${parentColumn(f)}`, `tr.${psrc(i)} AS ${parentFromColumn(f)}`];
    return [
      `${isFlagField(f) ? `coalesce(${effective}, 0)` : effective} AS ${f}`,
      `${own} AS ${ownColumn(f)}`,
      `${from} AS ${fromColumn(f)}`,
      ...parent,
    ];
  });
}

/**
 * [DATA-45] A date's group columns as read on row `a`, each only when the group reads (ADR 200 decision 54): the follower (the
 * do time, or a fixed time's instant), then a fixed time's `HH:MM` and zone.
 */
function groupColumnsOf(f: DateField): { name: string; own: (a: string) => string }[] {
  const g: DateGroupColumns = DATE_GROUPS[f];
  const follower = { name: followerOf(f), own: (a: string) => storedFollower(f, a) };
  if (!('at' in g)) return [follower];
  const withIt = (c: string) => (a: string) => `CASE WHEN ${storedFollower(f, a)} IS NOT NULL THEN ${a}.${c} END`;
  return [follower, { name: g.time, own: withIt(g.time) }, { name: g.zone, own: withIt(g.zone) }];
}

/**
 * [DATA-45] Each date's group, effective and own: the effective from the walk, carried with its date (else the task's own:
 * its date isn't inherited, or the task, in a parent cycle, has no walk row).
 */
function dateGroupColumns(carriedIndex: ReadonlyMap<string, number>): string[] {
  return DATE_FIELDS.flatMap((f) =>
    groupColumnsOf(f).flatMap((c) => {
      const own = c.own('t');
      const [i, j] = [carriedIndex.get(f), carriedIndex.get(c.name)];
      const effective =
        i === undefined || j === undefined
          ? own
          : `CASE WHEN tr.${col(i)} IS NOT NULL THEN tr.${col(j)} ELSE ${own} END`;
      return [`${effective} AS ${c.name}`, `${own} AS ${ownColumn(c.name)}`];
    }),
  );
}

/**
 * [DATA-45] [DATA-51] A series' count and a done copy's columns, as read (ADR 200 decision 50): what isn't readable reads as none,
 * a count as 0 unless an integer from 0 to the largest safe one, as `repeatDoneOf` reads it (R-410).
 */
const repeatViewColumns = (): string[] => [
  `CASE WHEN typeof(t.repeat_done) = 'integer' AND t.repeat_done BETWEEN 0 AND ${Number.MAX_SAFE_INTEGER} THEN t.repeat_done ELSE 0 END AS repeat_done`,
  `CASE WHEN ${isCopySql('t')} THEN t.repeat_of END AS repeat_of`,
  `${storedDateSql('repeat_date', 't')} AS repeat_date`,
  `CASE WHEN typeof(t.copy_of) = 'text' THEN t.copy_of END AS copy_of`,
];

/** [DATA-15] One typed column per property (effective, `__own`, `__from`), plus `__rank` for selects. */
function propertyColumns(properties: readonly PropertyColumn[], carriedIndex: ReadonlyMap<string, number>): string[] {
  return properties.flatMap((p, i) => {
    const k = carriedIndex.get(p.key);
    // [DATA-40] a multi-select's rows; a scalar, read only by a query that selects it (B-51); a date's from its row joined once (`dateJoins`)
    const own = p.type === 'date' ? `${dateJoin(i)}.value` : ownValue(p, 't');
    const raw = k === undefined ? own : `coalesce(${own}, tr.${col(k)})`;
    const read = (v: string) =>
      p.type === 'multi_select' ? v : p.type === 'date' ? propertyDateSql(v) : `json_extract(${v}, '$')`;
    const cols = [
      `${p.type === 'boolean' ? `coalesce(${read(raw)}, 0)` : read(raw)} AS ${quoteIdent(p.key)}`, // [DATA-31] a yes/no is never empty
      `${read(own)} AS ${quoteIdent(ownColumn(p.key))}`,
      `${k === undefined ? `CASE WHEN ${own} IS NOT NULL THEN t.id END` : `CASE WHEN ${own} IS NOT NULL THEN t.id ELSE tr.${src(k)} END`} AS ${quoteIdent(fromColumn(p.key))}`,
    ];
    if (p.type === 'select') {
      // A select with no options (all removed, here or on another device) ranks nothing: `CASE x ELSE …` is SQL SQLite refuses.
      const cases = (p.options ?? []).map((o, rank) => `WHEN ${quoteLiteral(o.id)} THEN ${rank}`).join(' ');
      cols.push(`${cases ? `CASE ${read(raw)} ${cases} ELSE NULL END` : 'NULL'} AS ${quoteIdent(rankColumn(p.key))}`);
    }
    if (p.type === 'date') {
      // [PROP-27] D122: its time, zone and instant, effective (carried whole with the value) and its own
      const [effective, owned, names] = [propertyGroupSql(raw), propertyGroupSql(own), propertyDateGroup(p.key)];
      for (const c of ['time', 'zone', 'at'] as const)
        cols.push(`${effective[c]} AS ${quoteIdent(names[c])}`, `${owned[c]} AS ${quoteIdent(ownColumn(names[c]))}`);
    }
    return cols;
  });
}

/** [PROP-27] The alias of a date property's own `task_prop` row in `tasks_v`'s projection, its `i`th property. */
const dateJoin = (i: number) => `dv${i}`;

/**
 * [PROP-27] A date property's own value, joined once per task: its many columns (the date, time, zone and instant, each effective
 * and own) read the one row instead of each looking it up (at 10,000 tasks, a third holding one, reading every column took 1.46 s that way,
 * 0.47 s joined, and 0.41 s without the property; Node, 2026-11-10).
 * The row is `ownRow`'s: live, JSON, the lowest id's, holding a date.
 */
function dateJoins(properties: readonly PropertyColumn[]): string {
  return properties
    .map((p, i) =>
      p.type !== 'date'
        ? ''
        : `
    LEFT JOIN task_prop ${dateJoin(i)} ON ${dateJoin(i)}.id = ${ownRow(p.id, 't', 'id', datedSql)}`,
    )
    .join('');
}

/**
 * The CTEs that define `tasks_v`, for use after `WITH RECURSIVE`. Columns: every `task` column
 * with spec names (`created_at`, `updated_at`), `tags` (JSON array), one column per property
 * (plus `<key>__rank` for selects), and `depth`, `root_id`, `ancestor_ids` (JSON, nearest first),
 * `child_count`, `open_child_count`, `is_leaf`. `inherited`: the built-in fields inherited down a
 * branch ([DATA-31]); properties say it themselves. `columns`: the storage's own (ADR 057).
 *
 * Tasks whose parent chain loops (a cycle created by concurrent moves on two devices) are still
 * listed, with NULL `depth`, `root_id` and `ancestor_ids`, so the cycle repair can find them.
 *
 * `forIds` (B-51): only the tasks whose ids its one parameter lists, as a JSON array (`withTasksViewOf`): the same rows
 * for those tasks, built from their own branches, not the whole account.
 */
export function tasksViewCtes(
  properties: readonly PropertyColumn[],
  o: { inherited: readonly InheritableField[]; columns: StorageColumns; forIds?: boolean },
): string {
  const carried = carriedFields(properties, o.inherited);
  const carriedIndex = new Map(carried.map((c, i) => [c.name, i]));
  const props = propertyColumns(properties, carriedIndex);
  const { created, changed } = o.columns;
  const wanted = 'SELECT id FROM wanted';
  return `${o.forIds ? `wanted(id) AS (SELECT value FROM json_each(?)),${treeUpCte(carried, wanted)}` : treeCte(carried)},
tasks_v AS (
  SELECT t.id, t.parent_id, t.order_key, t.title, t.notes, ${readStatus('t')} AS status, ${readKind('t')} AS kind, ${textTimestamp('completed_at')},
         ${[...dateGroupColumns(carriedIndex), ...repeatViewColumns()].join(',\n         ')},
         t.recurrence, t.recurrence IS NOT NULL AS repeats, t.created_by, t.updated_by, ${textTimestamp('deleted_at')}, t.purged_at, t.creation_undone,
         ${builtinColumns(carriedIndex).join(',\n         ')},
         t.created_at AS created_at, coalesce(t.${changed}, t.${created}) AS updated_at,
         (SELECT coalesce(json_group_array(tag), '[]') FROM (SELECT tag FROM task_tag
            WHERE task_id = t.id AND ${notDeleted()} ORDER BY tag)) AS tags,
         tr.depth, tr.root_id, tr.ancestor_ids,
         (SELECT count(*) FROM task c WHERE c.parent_id = t.id AND ${taskIs('live', 'c')}) AS child_count,
         (SELECT count(*) FROM task c WHERE c.parent_id = t.id AND ${taskIs('live', 'c')} AND ${statusIs('open', 'c')}) AS open_child_count,
         NOT EXISTS (SELECT 1 FROM task c WHERE c.parent_id = t.id AND ${taskIs('live', 'c')}) AS is_leaf${props.length ? `,\n         ${props.join(',\n         ')}` : ''}
    FROM task t
    LEFT JOIN tree tr ON tr.id = t.id${dateJoins(properties)}
    WHERE ${taskIs('live', 't')}${o.forIds ? ` AND t.id IN (${wanted})` : ''}
)`;
}
