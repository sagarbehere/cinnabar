// tasks_v: the query-time projection filters compile against ([DATA-14]–[DATA-16], [TREE-08]).
// It's plain SQL (common table expressions), so every adapter can run it. Core owns it (ADR 059):
// it decides values (inheritance, depth, cycles); the storage's own columns come from `columns`.

import type { InheritableField, PropId, PropKey } from '@cinnabar/filter';
import { fromColumn, INHERITABLE_FIELDS, isDateField, isFlagField, ownColumn, parentColumn, parentFromColumn, quoteIdent, quoteLiteral, rankColumn } from '@cinnabar/filter';
import type { StorageColumns } from '@cinnabar/storage/adapter';
import { notDeleted, taskIs } from './lifecycle';
import { inheritedFieldsOf } from './inherited-fields';
import { MAX_DEPTH, topLevel } from './tree';
import { readStatus, statusIs } from './status';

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

/**
 * [DATA-15] A property's own stored value on row `a`, as every SQL read of one takes it: live, and only when it is
 * JSON (ADR 124 decision 5), so one that isn't reads as not set. `tasks_v`'s join of each property applies the same test.
 */
export const storedPropValue = (propertyId: PropId, a: string) =>
  `(SELECT v.value FROM task_prop v WHERE v.task_id = ${a}.id AND v.property_id = ${quoteLiteral(propertyId)} AND ${notDeleted('v')} AND json_valid(v.value))`;
/**
 * [DATA-43] A date field's or the do time's stored value on row `a`, only when it is one: a real date in `YYYY-MM-DD`
 * form (as `isIsoDate`, whose `Date.UTC` reads years before 0100 as 19xx), or `HH:MM`; else it reads as not set.
 */
const storedDate = (column: string, a: string) =>
  `(CASE WHEN ${a}.${column} GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]' AND ${a}.${column} >= '0100' AND date(${a}.${column}) = ${a}.${column} THEN ${a}.${column} END)`;
const storedTime = (a: string) => `(CASE WHEN ${a}.do_time GLOB '[0-2][0-9]:[0-5][0-9]' AND ${a}.do_time < '24' THEN ${a}.do_time END)`;
/** An inheritable built-in's own stored value on row `a`, as read ([DATA-43]). */
const ownBuiltin = (f: string, a: string) => (isDateField(f) ? storedDate(f, a) : `${a}.${f}`);

/** A `task_prop` value of `p` on row `a`. */
const propValue = (p: PropertyColumn, a: string) => storedPropValue(p.id, a);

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
}

/**
 * [DATA-31] Effective values of inherited fields are carried down the tree walk: a task's own value
 * if set, else its parent's effective value. `s…` carries the id of the task it came from.
 */
function carriedFields(properties: readonly PropertyColumn[], inherited: readonly InheritableField[]): Carried[] {
  const fields = inheritedFieldsOf({ inherited, properties });
  return [
    ...fields.builtin.map((f) => ({ name: f, own: (a: string) => ownBuiltin(f, a) })),
    ...fields.properties.map((p) => ({ name: p.key, own: (a: string) => ownValue(p, a) })),
  ];
}

/** The recursive walk from each root: depth, root, ancestors (nearest first), and the carried values. */
function treeCte(carried: readonly Carried[]): string {
  const flags = carried.flatMap((c, i) => (isFlagField(c.name) ? [i] : []));
  const treeCols = [...carried.flatMap((_, i) => [col(i), src(i)]), ...flags.flatMap((i) => [pcol(i), psrc(i)])];
  const rootVals = [...carried.flatMap((c) => [c.own('r'), `CASE WHEN ${c.own('r')} IS NOT NULL THEN r.id END`]), ...flags.flatMap(() => ['NULL', 'NULL'])];
  const childVals = [
    ...carried.flatMap((c, i) => [
      `coalesce(${c.own('c')}, p.${col(i)})`,
      `CASE WHEN ${c.own('c')} IS NOT NULL THEN c.id ELSE p.${src(i)} END`,
    ]),
    // [UI-44] What following the parent gives: the parent's carried value and its source.
    ...flags.flatMap((i) => [`p.${col(i)}`, `p.${src(i)}`]),
  ];
  return `
tree(id, root_id, depth, path, ancestor_ids${extra(treeCols)}) AS (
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

/** Each inheritable built-in: effective value, own value (`__own`) and source (`__from`); a flag also its parent's (`__parent`, `__pfrom`). */
function builtinColumns(carriedIndex: ReadonlyMap<string, number>): string[] {
  return INHERITABLE_FIELDS.flatMap((f) => {
    const i = carriedIndex.get(f);
    const own = ownBuiltin(f, 't');
    const effective = i === undefined ? own : `coalesce(tr.${col(i)}, ${own})`;
    const from = i === undefined ? `CASE WHEN ${own} IS NOT NULL THEN t.id END` : `CASE WHEN ${own} IS NOT NULL THEN t.id ELSE tr.${src(i)} END`;
    // [UI-44] ADR 151: a flag's value as its parent gives it (no when not inherited, or a root's), and from where.
    const parent = !isFlagField(f) ? [] : i === undefined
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

/** [DATA-15] One typed column per property (effective, `__own`, `__from`), plus `__rank` for selects. */
function propertyColumns(properties: readonly PropertyColumn[], carriedIndex: ReadonlyMap<string, number>): string[] {
  return properties.flatMap((p, i) => {
    const k = carriedIndex.get(p.key);
    const own = p.type === 'multi_select' ? optionList(p, 't') : `p${i}.value`; // [DATA-40] a multi-select's rows
    const raw = k === undefined ? own : `coalesce(${own}, tr.${col(k)})`;
    const read = (v: string) => (p.type === 'multi_select' ? v : `json_extract(${v}, '$')`);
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
    return cols;
  });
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
 */
export function tasksViewCtes(properties: readonly PropertyColumn[], o: { inherited: readonly InheritableField[]; columns: StorageColumns }): string {
  const carried = carriedFields(properties, o.inherited);
  const carriedIndex = new Map(carried.map((c, i) => [c.name, i]));
  const propJoins = properties.map(
    (p, i) => `LEFT JOIN task_prop p${i} ON p${i}.task_id = t.id AND p${i}.property_id = ${quoteLiteral(p.id)} AND ${notDeleted(`p${i}`)} AND json_valid(p${i}.value)`, // [DATA-15] ADR 124 decision 5
  );
  const props = propertyColumns(properties, carriedIndex);
  const { created, changed } = o.columns;
  return `${treeCte(carried)},
tasks_v AS (
  SELECT t.id, t.parent_id, t.order_key, t.title, t.notes, ${readStatus('t')} AS status, t.completed_at, ${storedTime('t')} AS do_time,
         t.recurrence, t.created_by, t.updated_by, t.deleted_at, t.purged_at, t.creation_undone,
         ${builtinColumns(carriedIndex).join(',\n         ')},
         t.created_at AS created_at, coalesce(t.${changed}, t.${created}) AS updated_at,
         (SELECT coalesce(json_group_array(tag), '[]') FROM (SELECT tag FROM task_tag
            WHERE task_id = t.id AND ${notDeleted()} ORDER BY tag)) AS tags,
         tr.depth, tr.root_id, tr.ancestor_ids,
         (SELECT count(*) FROM task c WHERE c.parent_id = t.id AND ${taskIs('live', 'c')}) AS child_count,
         (SELECT count(*) FROM task c WHERE c.parent_id = t.id AND ${taskIs('live', 'c')} AND ${statusIs('open', 'c')}) AS open_child_count,
         NOT EXISTS (SELECT 1 FROM task c WHERE c.parent_id = t.id AND ${taskIs('live', 'c')}) AS is_leaf${props.length ? `,\n         ${props.join(',\n         ')}` : ''}
    FROM task t
    LEFT JOIN tree tr ON tr.id = t.id
    ${propJoins.join('\n    ')}
    WHERE ${taskIs('live', 't')}
)`;
}
