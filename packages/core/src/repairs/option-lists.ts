// [DATA-40] A multi-select value still stored as a JSON list in its `task_prop` row: written before
// values moved to rows, by an older version, or brought by an older export (ADR 087 decision 6).
import type { CoreContext } from '../context';
import { notDeleted } from '../lifecycle';
import { writeOptionRows } from '../task-options';
import { inTx } from '../tasks';

/**
 * Takes each such list as the latest intent for its task: the task's live rows become exactly the
 * list, and the JSON value is cleared, so every device writes the same rows with the same ids. In
 * `task_prop` id order, one transaction; not undoable. Nothing the person sees changes, so it has no
 * toast. Returns the ids of the `task_prop` rows it moved.
 */
export async function repairOptionLists(ctx: CoreContext): Promise<string[]> {
  const lists = await ctx.storage.query<{ id: string; task_id: string; property_id: string; value: string }>({
    sql: `SELECT v.id, v.task_id, v.property_id, v.value FROM task_prop v JOIN property_def d ON d.id = v.property_id
          WHERE d.type = 'multi_select' AND ${notDeleted('d')} AND ${notDeleted('v')} AND v.value IS NOT NULL
            AND (CASE WHEN json_valid(v.value) THEN json_type(v.value) END) = 'array'
          ORDER BY v.id`,
    params: [],
  });
  if (!lists.length) return [];
  await inTx(ctx, async (tx) => {
    for (const l of lists) await writeOptionRows(tx, ctx, { taskId: l.task_id, propertyId: l.property_id, options: JSON.parse(l.value) as string[] });
  });
  ctx.logger.warn(`Moved ${lists.length} multi-select values from lists to rows.`, lists.map((l) => l.id));
  return lists.map((l) => l.id);
}
