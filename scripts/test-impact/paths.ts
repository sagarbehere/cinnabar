// ADR 042: where the test runs' records are kept. Per machine, shared by every checkout on it
// (the background full run records in ~/cinnabar-verify, `verify:fast` reads in the working one).
import { homedir } from 'node:os';
import { join } from 'node:path';

export const impactDir = (): string =>
  process.env.TEST_IMPACT_DIR ?? join(homedir(), '.cache', 'cinnabar', 'test-impact');
/** One JSON line per run of either tier (mechanism B). */
export const runsLog = (): string => join(impactDir(), 'runs.jsonl');

/**
 * What a full run writes into its own checkout (scripts/verify-commit.ts), relative to it: its log and each step's, its
 * reports, and the SLOWER tests' traces, kept as `traces/<commit>/<name>.zip` (ADR 078). Git must ignore
 * each, so none of it reads as a change of that checkout (a test checks it).
 */
export const fullRunOutputs = (sha: string) => {
  const short = sha.slice(0, 7);
  return {
    log: `verify-${short}.log`,
    /** A step's own output until its stage ends (steps side by side), then added to the log. */
    stepLog: (step: string) => `verify-${short}.${step.replaceAll(':', '-')}.log`,
    e2eJson: `e2e-${short}.json`,
    visualJson: `visual-${short}.json`,
    traces: 'traces',
  };
};

/** [ADR 045] A test is reported as slower when it took more than this many times its usual time… */
export const SLOWER_FACTOR = 3;
/** …and more than this many milliseconds longer. */
export const SLOWER_MIN_MS = 5_000;
