// [SYNC-02] How big a change is for sync, measured as Evolu measures it (`getMutationSize`, @evolu/common
// 8.12+): its protocol encoding, with a 16-byte id and timestamp. Evolu throws on a change over
// `maxMutationSize` (640,000 bytes) one op into a batch, so `checkMutation` refuses it first, on both adapters.
import { createBuffer, Id } from '@evolu/common';
import { createTimestamp, DbChange, encodeDbChange, maxMutationSize } from '@evolu/common/local-first';
import type { Row } from '../adapter';

export const MAX_CHANGE_BYTES: number = maxMutationSize;

const MEASURED_ID = Id.orThrow('A'.repeat(22)); // every id takes 16 bytes

/** The bytes one op's change takes in a sync message (id and `isDeleted` aside, as Evolu measures). */
export function changeBytes(table: string, values: Row): number {
  const measured = Object.fromEntries(Object.entries(values).filter(([c, v]) => v !== undefined && c !== 'id' && c !== 'isDeleted'));
  const buffer = createBuffer();
  encodeDbChange(buffer, { timestamp: createTimestamp(), change: DbChange.orThrow({ table, id: MEASURED_ID, values: measured, isInsert: true, isDelete: null }) });
  return buffer.getLength();
}
