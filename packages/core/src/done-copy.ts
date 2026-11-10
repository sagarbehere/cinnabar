// [DATA-57] A recurring task's done copy (ADR 200 decision 25, D132): the occurrence a move forward completed, kept in
// the Logbook under an id made from its series and date, so devices completing one occurrence write one copy. Written by
// the one writer of completions (`completions.ts`), every row whole and alive, so a copy whose creation was undone comes
// back (D-03); a copy this device has in the Trash, or deleted forever, is left alone.
import { ordinal, type IsoDate } from '@cinnabar/filter';
import type { Row } from '@cinnabar/storage/adapter';
import { inChunks, readAheadTx } from './chunks';
import { groupBy } from './group-by';
import { doneCopyId, formulaIdOf } from './ids';
import { creationUndone, deleted, lifecycleOf, notDeleted, revivedCreation } from './lifecycle';
import { blockPositionKeys } from './ordering';
import { textOrNull } from './query';
import { writableValues } from './tables';
import { BOOKKEEPING, type StepContext, type Tx } from './tx';

/** The occurrence a move forward completed: the series' row as stored before the step, and the anchor's stored date. */
export interface Occurrence {
  row: Row;
  date: IsoDate;
}

type CopyContext = Pick<StepContext, 'storage' | 'device'>;
/** A copy to write: its id, its occurrence, and its row as stored (none when there is none). */
interface Copy {
  id: string;
  occurrence: Occurrence;
  stored: Row | undefined;
}

/** [DATA-57] A task's own rows a copy takes as stored: its tags, its values (orphaned ones too) and its chosen options. */
// arch-exception(task-option-table): the copy copies the option rows as stored, under its own formula ids; it reads and writes nothing of what an option means
const OWN_ROWS = ['task_tag', 'task_prop', 'task_option'] as const;

const isLive = (stored: Row | undefined): boolean => stored !== undefined && lifecycleOf(stored) === 'live';
/** [DATA-57] A copy this device has in the Trash or deleted forever, not one whose creation an undo removed (D132). */
const leftAlone = (stored: Row | undefined): boolean => stored !== undefined && lifecycleOf(stored) !== 'live' && !creationUndone(stored);

/** [DATA-57] Writes the done copy of each occurrence, with its tags, values and options. */
export async function writeDoneCopiesTx(tx: Tx, ctx: CopyContext, occurrences: readonly Occurrence[]): Promise<void> {
  if (!occurrences.length) return;
  const named = occurrences.map((occurrence) => ({ id: doneCopyId(ctx, String(occurrence.row.id), occurrence.date), occurrence }));
  await readAheadTx(tx, ctx, 'task', named.map((c) => c.id));
  const copies = named.map((c): Copy => ({ ...c, stored: tx.storedAhead('task', c.id) })).filter((c) => !leftAlone(c.stored));
  const keys = await newPlaces(tx, ctx, copies.filter((c) => !isLive(c.stored)));
  for (const c of copies) await tx.upsert('task', c.id, copyRow(tx, ctx, c, keys.get(c.id)));
  await writeOwnRowsTx(tx, ctx, copies);
}

/** [DATA-57] Where each new copy goes: under its series' parent, after the last live child, in the order completed. */
async function newPlaces(tx: Tx, ctx: CopyContext, copies: readonly Copy[]): Promise<Map<string, string>> {
  const byParent = groupBy(copies, (c) => textOrNull(c.occurrence.row.parent_id), (c) => c.id);
  const keys = new Map<string, string>();
  for (const [parent, ids] of byParent) {
    const placed = await blockPositionKeys(tx, ctx, { parent, position: 'last', ids });
    ids.forEach((id, i) => keys.set(id, placed[i] as string));
  }
  return keys;
}

/**
 * [DATA-57] D132: the copy's row: every column of the occurrence's as stored (but its id and the storage's), done, without a
 * repeat, alive, signed by the step; its place and creation are a new copy's own, which a live copy keeps (no `orderKey`).
 */
function copyRow(tx: Tx, ctx: CopyContext, { occurrence: { row, date } }: Copy, orderKey: string | undefined): Row {
  const placed: Row = { parent_id: textOrNull(row.parent_id), order_key: orderKey ?? null, created_at: tx.time(), created_by: ctx.device };
  const values: Row = {};
  for (const [c, v] of Object.entries(writableValues(ctx.storage, row))) if (!(c in placed) && c !== BOOKKEEPING) values[c] = v;
  return {
    ...values,
    status: 'done', completed_at: tx.time(),
    recurrence: null, repeat_done: null, repeat_of: String(row.id), repeat_date: date, copy_of: null,
    ...revivedCreation('task'),
    ...(orderKey === undefined ? {} : placed),
  };
}

/**
 * [DATA-57] Each copy's tags, values and options: the occurrence's live rows, under the copy, written alive (of two live
 * rows for one key, the lowest id's, as [DATA-15] reads them); a live copy's own rows the occurrence no longer holds are deleted (D132).
 */
async function writeOwnRowsTx(tx: Tx, ctx: CopyContext, copies: readonly Copy[]): Promise<void> {
  const copyOf = new Map(copies.map((c) => [String(c.occurrence.row.id), c.id]));
  const owners = [...copyOf.keys(), ...copies.filter((c) => isLive(c.stored)).map((c) => c.id)];
  for (const table of OWN_ROWS) {
    const rows = (await inChunks(owners, (chunk, marks) => ctx.storage.query({ sql: `SELECT * FROM ${table} WHERE task_id IN (${marks}) AND ${notDeleted()}`, params: chunk })))
      .sort((a, b) => ordinal(String(a.id), String(b.id)));
    const wanted = new Map<string, Row>();
    for (const r of rows) {
      const copy = copyOf.get(String(r.task_id));
      if (copy === undefined) continue;
      const values: Row = { ...writableValues(ctx.storage, r), task_id: copy, ...revivedCreation(table) };
      const id = formulaIdOf(ctx, table, values) as string; // every table of OWN_ROWS has a formula
      if (!wanted.has(id)) wanted.set(id, values);
    }
    const extra = rows.filter((r) => !copyOf.has(String(r.task_id)) && !wanted.has(String(r.id))).map((r) => String(r.id));
    await readAheadTx(tx, ctx, table, [...wanted.keys(), ...extra]);
    for (const [id, values] of wanted) await tx.upsert(table, id, values);
    for (const id of extra) await tx.update(table, id, deleted(table));
  }
}
