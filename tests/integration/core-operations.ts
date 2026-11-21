// The catalogue of core's operations, for the tests that hold every one of them to a rule (§4 rule 10's two-replica tests,
// a selection holding a task and its subtask, ADR 216's decisions): each async export of packages/core/src/operations/*.ts, with its source.
// An operation writes through a `Tx`, so it is async; the modules' plain exports are checks (`propertyDefProblem`, …).
import { globSync } from 'node:fs';
import { join } from 'node:path';
import { isTestCode, REPO_ROOT } from '../../scripts/lib/paths';

export interface CoreOperation {
  name: string;
  source: string;
}

/** Every core operation, by its exported name, in file order then the module's. */
export async function coreOperations(): Promise<CoreOperation[]> {
  const files = globSync('packages/core/src/operations/*.ts', { cwd: REPO_ROOT })
    .filter((f) => !isTestCode(f))
    .sort();
  const out: CoreOperation[] = [];
  for (const f of files) {
    const mod = (await import(join(REPO_ROOT, f))) as Record<string, unknown>;
    for (const [name, value] of Object.entries(mod))
      if (typeof value === 'function' && value.constructor.name === 'AsyncFunction')
        out.push({ name, source: String(value) });
  }
  return out;
}
