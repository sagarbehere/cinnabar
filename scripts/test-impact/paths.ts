// ADR 042: where test impact analysis keeps its state. Per machine, shared by every checkout on it
// (the background full run records in ~/cinnabar-verify, `verify:fast` reads in the working one).
import { homedir } from 'node:os';
import { join } from 'node:path';

export const impactDir = (): string => process.env.TEST_IMPACT_DIR ?? join(homedir(), '.cache', 'cinnabar', 'test-impact');
/** The coverage map: which source lines each end-to-end test ran. */
export const mapFile = (): string => join(impactDir(), 'map.json');
/** Per-test coverage written by the Playwright workers during a recording run, merged at its end. */
export const rawDir = (): string => join(impactDir(), 'raw');
/** One JSON line per run of either tier (mechanism B). */
export const runsLog = (): string => join(impactDir(), 'runs.jsonl');

/** [ADR 042] A map older than this many commits isn't trusted: everything runs. */
export const MAX_MAP_AGE = 20;
/** [ADR 042] Choosing more than this share of the suite saves little: everything runs. */
export const MAX_SHARE = 0.5;
/** [ADR 042] Time budgets on the Mac (mechanism E), in seconds; ×2.5 on a slow machine (E2E_SLOW_MACHINE). */
export const BUDGET_SECONDS = { fast: 90, full: 360 } as const;
export const budgetScale = (): number => (process.env.E2E_SLOW_MACHINE ? 2.5 : 1);
