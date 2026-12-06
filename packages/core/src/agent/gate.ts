// ADR 250 decision 11: an agent never writes over what it can't read. Gate (a), the account being newer: storage has
// set aside, or a newer build has added, synced data this version's schema doesn't know. The step runner refuses every
// write while it holds, saying so in decision 11's words, and skips the repairs (unit 4i); gate (b), values in the rows a step
// touches, is 4c-1b's.
import type { CoreContext } from '../context';

/** Decision 11 (a): the `table.column`s of newer data the account holds, sorted; empty when it holds none. */
export const accountIsNewer = (ctx: Pick<CoreContext, 'storage'>): Promise<readonly string[]> =>
  ctx.storage.newerData();
