// [DATA-31] The values tasks hold themselves for a property, as stored: the one reader of them, for a type
// change, an option's users and what a branch passes down (ADR 158). Below `query.ts`, which builds the
// schema from it, so it takes a property by the parts it reads.
import { isLiteral, isRecord, type PropId } from '@cinnabar/filter';
import type { CoreContext } from './context';
import { parsedJson } from './json';
import { notDeleted, taskIs } from './lifecycle';
import { optionLists } from './task-options';

/**
 * [DATA-41] ADR 251: whether a decoded value has the shape a property of `type` holds as its own (a multi-select's are its
 * rows): a date's text, or an object holding one, for a date; a scalar for any other. As `tasks_v`'s `ownRow` takes one.
 */
const ownShape = (type: string, v: unknown): boolean =>
  type === 'date' ? typeof v === 'string' || (isRecord(v) && typeof v.date === 'string') : isLiteral(v); // a scalar, as filter's literals are

/** One task's own stored value of a property (decoded). */
export interface StoredValue {
  task: string;
  value: unknown;
}

/**
 * The one reader of the values tasks hold themselves for `p`, in task id order: each task with a value
 * (in the Trash too, unless `liveTasks`). [DATA-40] A multi-select's from its live rows, as `tasks_v`
 * reads it.
 */
export async function storedValues(
  ctx: CoreContext,
  p: { id: PropId; type: string; options: readonly { id: string }[] },
  o: { liveTasks?: boolean } = {},
): Promise<StoredValue[]> {
  const live = o.liveTasks ? `AND task_id IN (SELECT id FROM task WHERE ${taskIs('live')})` : '';
  const props = (
    await ctx.storage.query<{ task_id: string; value: string }>({
      sql: `SELECT task_id, value FROM task_prop WHERE property_id = ? AND ${notDeleted()} AND value IS NOT NULL ${live} ORDER BY task_id, id`,
      params: [p.id],
    })
  )
    .flatMap((r) => {
      // [DATA-15] a value that isn't JSON reads as not set (ADR 124 decision 5)
      const read = parsedJson(r.value);
      return read ? [{ task: r.task_id, value: read.value }] : [];
    })
    .filter((v, i, all) => i === 0 || all[i - 1]!.task !== v.task) // R-246: one per task, the lowest id's, as `tasks_v` reads it
    .filter((v) => ownShape(p.type, v.value)); // [DATA-41] ADR 251: another shape is no value of its own
  if (p.type !== 'multi_select') return props;
  return [...(await optionLists(ctx, p, { where: live }))].map(([task, value]) => ({ task, value }));
}
