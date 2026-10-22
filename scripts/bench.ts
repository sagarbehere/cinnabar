/**
 * npm run bench              measure the performance budget and compare with the baseline
 * npm run bench -- --update  record the current numbers as the new baseline
 *
 * Warns (exit 0) when a number is more than 20% slower than the baseline ([UI-36], [UI-37]).
 */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { measure, type PerfResult } from '../tests/perf/measure';
import { REPO_ROOT } from './lib/paths';
import { slowerThanBaseline } from './lib/stats';

const BASELINE = join(REPO_ROOT, 'tests/perf/baseline.json'); // R-225: from the repository, whatever the working directory
const KEYS = ['openView', 'filterRequery', 'loadSchema'] as const;

const result = await measure();
console.log(`bench: ${result.tasks} tasks, depth ${result.deepest + 1}; Today shows ${result.todayCount}`);
for (const k of KEYS) console.log(`  ${k.padEnd(14)} ${result[k].toFixed(1)} ms`);

if (process.argv.includes('--update') || !existsSync(BASELINE)) {
  writeFileSync(BASELINE, `${JSON.stringify(Object.fromEntries(KEYS.map((k) => [k, Math.round(result[k] * 10) / 10])), null, 2)}\n`);
  console.log(`bench: wrote ${BASELINE}`);
} else {
  const base = JSON.parse(readFileSync(BASELINE, 'utf8')) as Pick<PerfResult, (typeof KEYS)[number]>;
  for (const { key: k, change } of slowerThanBaseline(base, result, KEYS)) {
    console.warn(`warning: ${k} is ${(change * 100).toFixed(0)}% slower than the baseline (${base[k]} ms → ${result[k].toFixed(1)} ms)`);
  }
}
