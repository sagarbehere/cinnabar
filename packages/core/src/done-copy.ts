// [DATA-57] A recurring task's done copy (ADR 200 decision 25, D132): the occurrence a move forward completed, kept in
// the Logbook under an id made from its series and date, so devices completing one occurrence write one copy; [DATA-56]
// its subtasks' copies under it (decision 24, D133). Written by the one writer of completions (`completions.ts`), every row
// alive, so a copy whose creation was undone comes back (D-03); a copy this device has in the Trash, or deleted forever,
// is left alone, and so is a subtask's copy under it.
import { storedName, type NamedRow } from './one-line';
import { ordinal, type IsoDate } from '@cinnabar/filter';
import type { Row } from '@cinnabar/storage/adapter';
import { inChunks, readAheadTx } from './chunks';
import { groupBy } from './group-by';
import { doneCopyId, formulaIdOf } from './ids';
import { creationUndone, deleted, lifecycleOf, notDeleted, revivedCreation } from './lifecycle';
import { blocksPositionKeys } from './ordering';
import { textOrNull } from './query';
import { copiedValues, TASK_ROW_TABLES, type TaskRowTable } from './tables';
import { withKindAsStored } from './task-kind';
import { BOOKKEEPING, type CopyEdits, type StepContext, type Tx } from './tx';

/**
 * What a copy is of: a task's row as stored before the step (the series', or one of its subtasks'), and the series'
 * occurrence (its id, and the anchor's stored date); [DATA-56] for a subtask, the copy it goes under and its own
 * `completed_at` when it was done before the step (null: the step's time).
 */
export interface Occurrence {
  row: Row;
  series: { id: string; date: IsoDate };
  sub?: { under: string; completedAt: string | null };
}

type CopyContext = Pick<StepContext, 'storage' | 'device'>;
/** A copy to write: its id, where a new one goes, its occurrence, and its row as stored (none when there is none). */
interface Copy {
  id: string;
  parent: string | null;
  occurrence: Occurrence;
  stored: Row | undefined;
  /** [DROP-13] A drop's changes to the occurrence, laid over its values and rows (D135). */
  edits: CopyEdits | undefined;
}

/** [DATA-57] [DATA-56] The id of `o`'s copy: the series' occurrence's, or a subtask's in it. */
export const copyIdOf = (ctx: Pick<StepContext, 'storage'>, o: Occurrence): string =>
  doneCopyId(ctx, o.series.id, o.series.date, o.sub ? String(o.row.id) : null);

const isLive = (stored: Row | undefined): boolean => stored !== undefined && lifecycleOf(stored) === 'live';
/** [DATA-57] A copy this device has in the Trash or deleted forever, not one whose creation an undo removed (D132). */
const leftAlone = (stored: Row | undefined): boolean =>
  stored !== undefined && lifecycleOf(stored) !== 'live' && !creationUndone(stored);

/**
 * [DATA-57] [DATA-56] Writes the done copy of each occurrence, with its tags, values and options; `occurrences` lists a
 * parent copy before the copies under it.
 */
export async function writeDoneCopiesTx(tx: Tx, ctx: CopyContext, occurrences: readonly Occurrence[]): Promise<void> {
  if (!occurrences.length) return;
  const named = occurrences.map((occurrence) => {
    const hint = tx.hintOf(String(occurrence.row.id));
    const edits = hint && 'copy' in hint ? hint.copy : undefined;
    const parent =
      edits?.parent !== undefined ? edits.parent : (occurrence.sub?.under ?? textOrNull(occurrence.row.parent_id)); // [DROP-13] a rule's move
    return { id: copyIdOf(ctx, occurrence), parent, occurrence, edits };
  });
  await readAheadTx(
    tx,
    ctx,
    'task',
    named.map((c) => c.id),
  );
  const skipped = new Set<string>();
  const copies = named
    .map((c): Copy => ({ ...c, stored: tx.storedAhead('task', c.id) }))
    .filter((c) => {
      const skip = leftAlone(c.stored) || (c.occurrence.sub !== undefined && skipped.has(c.occurrence.sub.under)); // left alone with its parent copy (D133)
      if (skip) skipped.add(c.id);
      return !skip;
    });
  const keys = await newPlaces(
    tx,
    ctx,
    copies.filter((c) => !isLive(c.stored) || c.edits?.parent !== undefined),
  ); // a rule's move places a live copy too
  for (const c of copies) await tx.upsert('task', c.id, copyRow(tx, ctx, c, keys.get(c.id)));
  await writeOwnRowsTx(tx, ctx, copies);
}

/** [DATA-57] [DATA-56] Where each new copy goes: under its parent, after the last live child, in the order given; every parent's children read together (decision 36). */
function newPlaces(tx: Tx, ctx: CopyContext, copies: readonly Copy[]): Promise<Map<string, string>> {
  return blocksPositionKeys(
    tx,
    ctx,
    groupBy(
      copies,
      (c) => c.parent,
      (c) => c.id,
    ),
    'last',
  );
}

/**
 * [DATA-57] The copy's row: every column of the occurrence's as stored (but its id, the storage's, and by [DATA-23]'s
 * rule a column this version doesn't know), done, without a repeat, alive, signed by the step; placed when given an
 * `orderKey` (a new copy, or a rule's move, [DROP-13]); its creation a new copy's own, which a live copy keeps.
 */
function copyRow(
  tx: Tx,
  ctx: CopyContext,
  { parent, occurrence: { row, series, sub }, edits, stored }: Copy,
  orderKey: string | undefined,
): Row & NamedRow {
  const placed: Row = { parent_id: parent, order_key: orderKey ?? null };
  const created: Row = { created_at: tx.time(), created_by: ctx.device };
  const values: Row & NamedRow = {};
  for (const [c, v] of Object.entries(copiedValues(ctx.storage, 'task', row)))
    if (c === 'title')
      values.title = storedName(v); // [DATA-68]
    else if (!(c in placed) && !(c in created) && c !== BOOKKEEPING) values[c] = v;
  return {
    ...withKindAsStored(values, stored), // [DATA-69] a task's copy writes no kind, a reminder's keeps it (ADR 260 decision 14)
    ...edits?.task, // [DROP-13] the dates and yes/no values a drop's rules gave it
    status: 'done',
    completed_at: sub?.completedAt ?? tx.time(),
    recurrence: null,
    repeat_done: null,
    repeat_of: series.id,
    repeat_date: series.date,
    copy_of: sub ? String(row.id) : null,
    ...revivedCreation('task'),
    ...(orderKey === undefined ? {} : placed),
    ...(isLive(stored) ? {} : created),
  };
}

/**
 * [DATA-57] Each copy's tags, values and options: the occurrence's live rows, under the copy, written alive (of two live
 * rows for one key, the lowest id's, as [DATA-15] reads them); a stored copy's live rows the occurrence doesn't hold are deleted (D132).
 */
async function writeOwnRowsTx(tx: Tx, ctx: CopyContext, copies: readonly Copy[]): Promise<void> {
  const copyOf = new Map(copies.map((c) => [String(c.occurrence.row.id), c.id]));
  const editsOf = new Map(copies.flatMap((c) => (c.edits ? [[c.id, c.edits] as const] : [])));
  const owners = [...copyOf.keys(), ...copies.filter((c) => c.stored !== undefined).map((c) => c.id)]; // a copy brought back loses strays too (review F1)
  for (const table of TASK_ROW_TABLES) {
    // [DATA-57] its tags, values (orphaned ones too) and chosen options, as stored
    const rows = (
      await inChunks(owners, (chunk, marks) =>
        ctx.storage.query({
          sql: `SELECT * FROM ${table} WHERE task_id IN (${marks}) AND ${notDeleted()}`,
          params: chunk,
        }),
      )
    ).sort((a, b) => ordinal(String(a.id), String(b.id)));
    const wanted = new Map<string, Row>();
    for (const r of rows) {
      const copy = copyOf.get(String(r.task_id));
      if (copy === undefined || editedOut(table, r, editsOf.get(copy))) continue;
      const values: Row = { ...copiedValues(ctx.storage, table, r), task_id: copy, ...revivedCreation(table) };
      const id = formulaIdOf(ctx, table, values) as string; // every table of a task's rows has a formula
      if (!wanted.has(id)) wanted.set(id, values);
    }
    for (const [copy, edits] of editsOf)
      for (const values of editedRows(table, copy, edits))
        wanted.set(formulaIdOf(ctx, table, values) as string, values);
    const extra = rows
      .filter((r) => !copyOf.has(String(r.task_id)) && !wanted.has(String(r.id)))
      .map((r) => String(r.id));
    await readAheadTx(tx, ctx, table, [...wanted.keys(), ...extra]);
    for (const [id, values] of wanted) await tx.upsert(table, id, values);
    for (const id of extra) await tx.update(table, id, deleted(table));
  }
}

/** [DROP-13] Whether a drop's rules take an occurrence's row off its copy: a tag they remove, a value of a property they change. */
function editedOut(table: TaskRowTable, r: Row, edits: CopyEdits | undefined): boolean {
  if (!edits) return false;
  return table === 'task_tag'
    ? edits.tags.remove.includes(String(r.tag))
    : edits.props.some((p) => p.propertyId === r.property_id);
}

/** [DROP-13] The rows a drop's rules add to a copy, of `table`: the tags they add, the values and options of the properties they change. */
function editedRows(table: TaskRowTable, copy: string, edits: CopyEdits): Row[] {
  const alive = revivedCreation(table);
  if (table === 'task_tag') return edits.tags.add.map((tag) => ({ task_id: copy, tag, ...alive }));
  if (table === 'task_prop')
    return edits.props.flatMap((p) =>
      p.options === null && p.value !== null
        ? [{ task_id: copy, property_id: p.propertyId, value: p.value, ...alive }]
        : [],
    );
  return edits.props.flatMap((p) =>
    (p.options ?? []).map((option) => ({ task_id: copy, property_id: p.propertyId, option_id: option, ...alive })),
  );
}
