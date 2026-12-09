// [SYNC-02] How big a change is for sync, measured as Evolu measures it (`getMutationSize`, @evolu/common
// 8.12+): its protocol encoding, with a 16-byte id and timestamp. Evolu throws on a change over
// `maxMutationSize` (640,000 bytes) one op into a batch, so `checkMutation` refuses it first, on both adapters.
import { createBuffer, Id } from '@evolu/common';
import { createTimestamp, DbChange, encodeDbChange, maxMutationSize } from '@evolu/common/local-first';
import type { MutationOp, Row } from '../adapter';

export const MAX_CHANGE_BYTES: number = maxMutationSize;

const MEASURED_ID = Id.orThrow('A'.repeat(22)); // every id takes 16 bytes

/** The bytes one op's change takes in a sync message (id and `isDeleted` aside, as Evolu measures). */
export function changeBytes(table: string, values: Row): number {
  const measured = Object.fromEntries(
    Object.entries(values).filter(([c, v]) => v !== undefined && c !== 'id' && c !== 'isDeleted'),
  );
  const buffer = createBuffer();
  encodeDbChange(buffer, {
    timestamp: createTimestamp(),
    change: DbChange.orThrow({ table, id: MEASURED_ID, values: measured, isInsert: true, isDelete: null }),
  });
  return buffer.getLength();
}

/** [AGENT-45] The bytes synced ops take as sync encodes them: each op's change, measured as `changeBytes` measures it. */
export const syncBytes = (ops: readonly MutationOp[]): number =>
  ops.reduce((n, op) => n + changeBytes(op.table, op.values), 0);

/**
 * B-52: at least `changeBytes`, without encoding: what a change could take if every UTF-16 unit of its text took 4 bytes and
 * every value 16 more (UTF-8 takes at most 3 a unit; MessagePack, for JSON text, at most 3 a unit too, a float's 9 bytes
 * needing 3 characters such as `1.5`), with 64 bytes for its version, timestamp, flags, id and lengths. Held to the encoder
 * by a property test (`size.test.ts`).
 */
export function changeBytesAtMost(table: string, values: Row): number {
  let bytes = 64 + 4 * table.length;
  for (const [column, value] of Object.entries(values))
    bytes += 16 + 4 * column.length + 16 + (typeof value === 'string' ? 4 * value.length : 0);
  return bytes;
}

/**
 * [SYNC-02] The bytes of a change over `MAX_CHANGE_BYTES`, or `null` for one within it: encoded only when the bound can't
 * tell (B-52: encoding every change of a 10,000-task import took about 0.6 s in Node).
 */
export function changeOverLimit(table: string, values: Row): number | null {
  if (changeBytesAtMost(table, values) <= MAX_CHANGE_BYTES) return null;
  const bytes = changeBytes(table, values);
  return bytes > MAX_CHANGE_BYTES ? bytes : null;
}
