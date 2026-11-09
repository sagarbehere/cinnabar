// [PROP-27] ADR 201 decision 2: the dates kept on chosen chip lists. Before ADR 201 a row showed Due and Deadline whatever its
// view's chips; a chosen list never named them. Once per view, by a mark of its own (R-374), each such list has them appended,
// so a view keeps showing them; a view that syncs in late is rewritten when it arrives. The owner's named exception to §4 rule
// 4 (nothing written at start-up but repairs): its races are stated in the ADR.
import { CHIP_FIELDS } from '@cinnabar/filter';
import type { CoreContext } from '../context';
import { notDeleted } from '../lifecycle';
import { markChipDatesTx, viewsWithChipDates } from '../settings';
import { inTx } from '../tx';
import { readViewJson } from '../views';

/** The dates a row showed whatever its view's chips: those on by default (Due date and Deadline), from the catalogue. */
const KEPT_DATES = CHIP_FIELDS.filter((f) => f.chip.look === 'date' && f.chip.byDefault).map((f) => f.name);

/**
 * Appends the kept dates (each only if absent) to each live view's chosen list that has no mark, and marks it, in id order,
 * signed `repair` by `maintenance()`. A list that can't be read is left as it is (the view needs repair, [PROP-12]), unmarked.
 * Nothing the person sees changes, so it has no toast. Returns the ids of the views it marked.
 */
export async function addDateChips(ctx: CoreContext): Promise<string[]> {
  const rows = await ctx.storage.query<{ id: string; chip_props: string }>({ sql: `SELECT id, chip_props FROM view WHERE chips = 'chosen' AND ${notDeleted()} ORDER BY id`, params: [] });
  const marked = await viewsWithChipDates(ctx, rows.map((r) => r.id));
  const todo = rows.flatMap((r) => {
    const read = marked.has(r.id) ? null : readViewJson('chip_props', r.chip_props);
    return read && 'value' in read ? [{ id: r.id, list: read.value as string[] }] : [];
  });
  if (!todo.length) return [];
  await inTx(ctx, async (tx) => {
    for (const v of todo) {
      const added = KEPT_DATES.filter((k) => !v.list.includes(k));
      if (added.length) await tx.update('view', v.id, { chip_props: JSON.stringify([...v.list, ...added]) });
      await markChipDatesTx(tx, ctx, v.id);
    }
  });
  return todo.map((v) => v.id);
}
