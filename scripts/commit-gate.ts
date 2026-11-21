/**
 * The pre-commit hook's check that `npm run verify:fast` passed on exactly what is being committed
 * (ADR 054). The rule is `passedOn` in test-impact/analysis.ts; this only wires it.
 */
import { git } from './lib/git';
import { passedOn } from './test-impact/analysis';
import { readRuns } from './test-impact/runlog';

const tree = git(['write-tree']);
if (!passedOn(readRuns(), tree)) {
  console.error(`commit-gate: no passed \`npm run verify:fast\` on the tree being committed (${tree.slice(0, 12)}).`);
  console.error(
    'commit-gate: run it with everything you commit staged and nothing else changed, then commit (ADR 054).',
  );
  process.exit(1);
}
