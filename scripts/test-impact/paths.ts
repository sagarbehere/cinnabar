// ADR 042: where test impact analysis keeps its state. Per machine, shared by every checkout on it
// (the background full run records in ~/cinnabar-verify, `verify:fast` reads in the working one).
import { homedir } from 'node:os';
import { join } from 'node:path';

export const impactDir = (): string => process.env.TEST_IMPACT_DIR ?? join(homedir(), '.cache', 'cinnabar', 'test-impact');
/** The coverage map: which source lines each end-to-end test ran. */
export const mapFile = (): string => join(impactDir(), 'map.json');
/** A full run's new map, until its end-to-end step has passed (ADR 048). */
export const pendingMapFile = (): string => join(impactDir(), 'map.pending.json');
/** Per-test coverage written by the Playwright workers during a recording run, merged at its end. */
export const rawDir = (): string => join(impactDir(), 'raw');
/** One JSON line per run of either tier (mechanism B). */
export const runsLog = (): string => join(impactDir(), 'runs.jsonl');

/**
 * What a full run writes into its own checkout (scripts/verify-commit.ts), relative to it: its log, its
 * reports, and the SLOWER tests' traces, kept as `traces/<commit>/<name>.zip` (ADR 078). Git must ignore
 * each, or the path-kind guard reads them as files of the repo (a test checks it).
 */
export const fullRunOutputs = (sha: string) => {
  const short = sha.slice(0, 7);
  return { log: `verify-${short}.log`, e2eJson: `e2e-${short}.json`, visualJson: `visual-${short}.json`, traces: 'traces' };
};

/** [ADR 042] A map older than this many commits isn't trusted: everything runs. */
export const MAX_MAP_AGE = 20;
/** [ADR 042] Choosing more than this share of the suite saves little: everything runs. */
export const MAX_SHARE = 0.5;
/**
 * [ADR 042, ADR 045] The fast tier's time budget on the Mac (mechanism E), in seconds, when it chose
 * some tests; ×2.5 on a slow machine (E2E_SLOW_MACHINE). The full run has none.
 */
export const FAST_BUDGET_SECONDS = 90;
/** [ADR 045] A test is reported as slower when it took more than this many times its usual time… */
export const SLOWER_FACTOR = 3;
/** …and more than this many milliseconds longer. */
export const SLOWER_MIN_MS = 5_000;
export const budgetScale = (): number => (process.env.E2E_SLOW_MACHINE ? 2.5 : 1);
