import { afterEach, describe, expect, it } from 'vitest';
import {
  checkConverged,
  devicesOf,
  generator,
  LONG,
  openReplicas,
  rounds,
  seedTotals,
  SEEDS,
  type Replicas,
  type Tally,
} from './kit';
import { randomEdit, WEIGHTS } from './edits';
import { addMockProperties, liveTasks } from '../../packages/core/src/testing';
import { scaledTimeout } from '../../scripts/lib/load-limits';

// The chaos test (ADR 156): three devices of one account go offline and online at random and make
// random edits through core's operations, as the app's commands do; then, all online and repaired,
// they must hold the same rows, one acyclic tree, no live task under a deleted parent, and a second
// repair must write nothing (§4 rule 4). The seed makes the edits repeatable (the timing of
// messages isn't). Short in the full run (`npm run test:evolu`); `npm run test:chaos` runs it long.

const ROUNDS = LONG ? 120 : 30;

let sync: Replicas | undefined;
afterEach(() => sync?.close());
const totals = seedTotals();

describe('chaos: three devices, random offline periods and concurrent edits', () => {
  for (const seed of SEEDS) {
    it(
      `[SYNC-06] [TREE-10] [TREE-18] seed ${seed}: all converge to one sound tree`,
      { timeout: scaledTimeout(LONG ? 300_000 : 60_000) },
      async () => {
        const s = (sync = await openReplicas());
        const r = generator(seed);
        const devices = devicesOf(s);
        await addMockProperties(devices[0]!.core);
        await s.settled();
        const tally: Tally = {};
        await rounds(s, devices, r, ROUNDS, (d) => randomEdit(d, r, tally));
        await checkConverged(s, devices);
        totals.add(tally);
        expect(
          (await liveTasks(devices[0]!.core)).length,
          'the run made too few tasks to test anything',
        ).toBeGreaterThan(5);
      },
    );
  }

  totals.itRanEveryKind(WEIGHTS.map(([edit]) => edit));
});
