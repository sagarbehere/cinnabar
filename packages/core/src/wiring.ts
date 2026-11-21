// The one place a context is made: core's parts that every step needs, wired together (ADR 200 decision 26, E-08).
// Above `tasks.ts` and `completions.ts`, so the context can carry the writer of completions without an import cycle.
import { writeCompletionsTx } from './completions';
import { writeDecisionsTx } from './decisions';
import { defaultLogger, type CoreContext, type CoreOptions } from './context';

/** A context for core's operations: the storage, this device, its clock, and the one writer of completions ([DATA-58]). */
export function createContext(o: CoreOptions): CoreContext {
  const ctx: CoreContext = {
    storage: o.storage,
    device: o.device,
    clock: o.clock,
    logger: o.logger ?? defaultLogger,
    ids: o.ids ?? (() => o.storage.createId()),
    writeCompletions: writeCompletionsTx,
    writeDecisions: (tx) => writeDecisionsTx(tx, ctx), // [DATA-63] reads settings, so it holds the whole context
  };
  return ctx;
}
