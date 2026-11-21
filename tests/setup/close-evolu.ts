// Every test file closes the Evolu cores it opened when it ends (R-118): a run reuses its workers, so a
// database left open lives on beside the next file's. `openTestCore` (`packages/core/src/testing.ts`) leaves
// how to close each one on the global, so this file needn't load core (and Evolu) into every test file.
import { afterAll } from 'vitest';

/** Closes every Evolu core this file opened (`evolu-close.test.ts` holds the global's name to core's). */
export async function closeOpenedEvolu(): Promise<void> {
  const opened = (globalThis as Record<symbol, unknown>)[Symbol.for('cinnabar.openedOnEvolu')] as
    (() => Promise<void>)[] | undefined;
  for (const dispose of opened?.splice(0) ?? []) await dispose();
}

afterAll(closeOpenedEvolu);
