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
import { storedScalarValue } from './tasks-view';
import { topLevel, walkUp } from './tree';
import { inChunks } from './chunks';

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
  return {
    task: Object.fromEntries(Object.entries(flags.task).map(([f, v]) => [f, column(v as SqlValue)])),
    props: new Map(flags.props.map(([p, v]) => [p, json(v)])),
  };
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
 * Each task's own value for each field (`owns`: SQL over the task `t`), or its nearest ancestor's ([DATA-31]), as
 * `tasks_v` shows it: an ancestor counts only when the walk up reaches a top-level task, so none in or below a cycle
 * (R-09d). One walk per `IN_CHUNK` tasks for every field (B-104: a walk per task and field, 1,365 queries for 331 tasks
 * dropped on the top level).
 */
export async function inheritedValuesOf(
  ctx: CoreContext,
  ids: readonly string[],
  owns: readonly string[],
): Promise<Map<string, SqlValue[]>> {
  const rows = await inChunks(ids, (chunk, marks) =>
    ctx.storage.query<Record<string, SqlValue>>({
      sql: `WITH RECURSIVE ${walkUp('up', `SELECT id AS start, id FROM task WHERE id IN (${marks})`, taskIs('live', 't'))},
            rooted AS (SELECT DISTINCT u.start FROM up u JOIN task r ON r.id = u.id WHERE ${topLevel('r')})
          SELECT up.start AS start, up.depth AS depth${owns.map((own, i) => `, ${own} AS v${i}`).join('')}
          FROM up JOIN task t ON t.id = up.id
          WHERE up.depth = 0 OR up.start IN (SELECT start FROM rooted)`,
      params: chunk,
    }),
  );
  const nearest = new Map<string, { depth: number[]; v: SqlValue[] }>(
    ids.map((id) => [id, { depth: owns.map(() => Infinity), v: owns.map(() => null) }]),
  );
  for (const r of rows) {
    const at = nearest.get(String(r.start))!; // the walk starts only at `ids`
    owns.forEach((_, i) => {
      const v = r[`v${i}`] ?? null;
      if (v !== null && Number(r.depth) < (at.depth[i] as number)) [at.depth[i], at.v[i]] = [Number(r.depth), v];
    });
  }
  return new Map([...nearest].map(([id, at]) => [id, at.v]));
}

/** [DATA-31] A built-in yes/no field's own column as stored: 1, 0, or null to inherit again (R-355: its one encoding). */
export const flagColumn = (v: boolean | null | undefined): 1 | 0 | null =>
  v === null || v === undefined ? null : v ? 1 : 0;

/**
 * The yes/no values a move writes: what [TREE-15] leaves (`rebasedFlagsOf`, read now), with the values the step
 * settled laid over it, each in its stored form (a column's 1, 0 or null; a property's value as JSON text).
 */
export function settledOver(
  rebased: { task: Row; props: [PropId, SqlValue][] },
  flags: SettledFlags | undefined,
): { task: Row; props: [PropId, SqlValue][] } {
  if (!flags) return rebased;
  const task: Row = { ...rebased.task };
  for (const [f, v] of Object.entries(flags.task)) if (f in task) task[f] = flagColumn(v);
  return {
    task,
    props: rebased.props.map(([p, v]) => [
      p,
      flags.props.has(p) ? (flags.props.get(p) == null ? null : JSON.stringify(flags.props.get(p))) : v,
    ]),
  };
}

/**
 * [TREE-15] A task moved under a new parent takes that branch's yes/no values (its own are cleared); moved to the top
 * level, it keeps what it had (its effective values become its own). Dates and other values are never touched by a move
 * (OQ-17). For each of `ids` (B-103): under a parent every one the same, cleared; at the top level each its own, read
 * for every task and field in one walk per `IN_CHUNK` (B-104).
 */
export async function rebasedFlagsOf(
  ctx: CoreContext,
  ids: readonly string[],
  parentId: string | null,
): Promise<Map<string, { task: Row; props: [PropId, SqlValue][] }>> {
  const { builtin, props } = await inheritedFlags(ctx);
  const values =
    parentId === null
      ? await inheritedValuesOf(ctx, ids, [
          ...builtin.map((f) => `t.${f}`),
          ...props.map((p) => storedScalarValue(p, 't')), // flags are yes/no properties: scalars
        ])
      : null;
  return new Map(
    ids.map((id) => {
      const v = values?.get(id);
      const task: Row = Object.fromEntries(builtin.map((f, i) => [f, v?.[i] ?? null]));
      return [id, { task, props: props.map((p, i): [PropId, SqlValue] => [p, v?.[builtin.length + i] ?? null]) }];
    }),
  );
}
