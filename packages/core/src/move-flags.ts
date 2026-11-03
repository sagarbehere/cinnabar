// What a move leaves a task's inherited yes/no values ([TREE-15]): the move's own rebasing, with the values a
// step settled (a view's rules, ADR 158) laid over it, written once with the move by `moveTaskTx` (ADR 157).
import type { FlagField, InheritableField, PropId } from '@cinnabar/filter';
import type { Row, SqlValue } from '@cinnabar/storage/adapter';
import type { CoreContext } from './context';
import { parsedJson } from './json';
import { taskIs } from './lifecycle';
import { schemaProperties } from './query';
import { inheritedFieldsOf } from './inherited-fields';
import { inheritedFields } from './settings';
import { storedPropValue } from './tasks-view';
import { topLevel, walkUp } from './tree';

/**
 * The own yes/no values the step that moves the task decided (a view's rules, ADR 158), laid over what the
 * move alone leaves for the inherited yes/no fields it finds when it writes: by built-in field, and by property id.
 */
export interface SettledFlags {
  task: Partial<Record<FlagField, boolean | null>>;
  props: ReadonlyMap<PropId, boolean | null>;
}

/**
 * The yes/no values a move wrote, read back from their stored forms as their readers read them (a column's 1 or 0;
 * a property's JSON `true` or `false`; anything else is no value, ADR 124): what a step that writes more after it diffs against.
 */
export function writtenFlags(flags: { task: Row; props: [PropId, SqlValue][] }): SettledFlags {
  const column = (v: SqlValue) => (v === 1 ? true : v === 0 ? false : null);
  const json = (v: SqlValue) => {
    const read = typeof v === 'string' ? parsedJson(v) : null;
    return typeof read?.value === 'boolean' ? read.value : null;
  };
  return { task: Object.fromEntries(Object.entries(flags.task).map(([f, v]) => [f, column(v as SqlValue)])), props: new Map(flags.props.map(([p, v]) => [p, json(v)])) };
}

/**
 * The inherited yes/no fields: built-in ones switched on, and the yes/no properties the schema shows marked
 * inherited, so a flagged one or the losing twin of a key gets no value no reader sees (R-73, [DATA-39], [PROP-22]).
 */
async function inheritedFlags(ctx: CoreContext): Promise<{ builtin: InheritableField[]; props: PropId[] }> {
  const { properties } = await schemaProperties(ctx);
  const flags = inheritedFieldsOf({ inherited: await inheritedFields(ctx), properties }, { flags: true });
  return { builtin: flags.builtin, props: flags.properties.map((p) => p.id) };
}

/**
 * A task's own value for a field, or its nearest ancestor's ([DATA-31]), as `tasks_v` shows it: an
 * ancestor counts only when the walk up reaches a top-level task, so none in or below a cycle (R-09d).
 */
async function inheritedValue(ctx: CoreContext, id: string, own: string): Promise<SqlValue> {
  const [row] = await ctx.storage.query<{ v: SqlValue }>({
    sql: `WITH RECURSIVE ${walkUp('up', 'SELECT id AS start, id FROM task WHERE id = ?', taskIs('live', 't'))}
          SELECT ${own} AS v FROM up JOIN task t ON t.id = up.id
          WHERE v IS NOT NULL AND (up.depth = 0 OR EXISTS (SELECT 1 FROM up u JOIN task r ON r.id = u.id WHERE ${topLevel('r')}))
          ORDER BY up.depth LIMIT 1`,
    params: [id],
  });
  return row?.v ?? null;
}

/** [DATA-31] A built-in yes/no field's own column as stored: 1, 0, or null to inherit again (R-355: its one encoding). */
export const flagColumn = (v: boolean | null | undefined): 1 | 0 | null => (v === null || v === undefined ? null : v ? 1 : 0);

/**
 * The yes/no values a move writes: what [TREE-15] leaves (`rebasedFlags`, read now), with the values the step
 * settled laid over it, each in its stored form (a column's 1, 0 or null; a property's value as JSON text).
 */
export function settledOver(rebased: { task: Row; props: [PropId, SqlValue][] }, flags: SettledFlags | undefined): { task: Row; props: [PropId, SqlValue][] } {
  if (!flags) return rebased;
  const task: Row = { ...rebased.task };
  for (const [f, v] of Object.entries(flags.task)) if (f in task) task[f] = flagColumn(v);
  return { task, props: rebased.props.map(([p, v]) => [p, flags.props.has(p) ? (flags.props.get(p) == null ? null : JSON.stringify(flags.props.get(p))) : v]) };
}

/**
 * [TREE-15] A task moved under a new parent takes that branch's yes/no values (its own are
 * cleared); moved to the top level, it keeps what it had (its effective values become its own).
 * Dates and other values are never touched by a move (OQ-17).
 */
export async function rebasedFlags(ctx: CoreContext, id: string, parentId: string | null) {
  const { builtin, props } = await inheritedFlags(ctx);
  const task: Row = {};
  const propValues: [PropId, SqlValue][] = [];
  for (const f of builtin) task[f] = parentId === null ? await inheritedValue(ctx, id, `t.${f}`) : null;
  for (const p of props) propValues.push([p, parentId === null ? await inheritedValue(ctx, id, storedPropValue(p, 't')) : null]);
  return { task, props: propValues };
}

/** `rebasedFlags` of each of `ids` (B-103): under a parent every one takes the branch's values, the same, read once; at the top level each its own. */
export async function rebasedFlagsOf(ctx: CoreContext, ids: readonly string[], parentId: string | null): Promise<Map<string, Awaited<ReturnType<typeof rebasedFlags>>>> {
  const out = new Map<string, Awaited<ReturnType<typeof rebasedFlags>>>();
  const under = parentId !== null && ids[0] !== undefined ? await rebasedFlags(ctx, ids[0], parentId) : null;
  for (const id of ids) out.set(id, under ?? (await rebasedFlags(ctx, id, parentId)));
  return out;
}
