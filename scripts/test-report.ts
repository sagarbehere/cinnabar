/**
 * npm run test:report    how the tests are doing (ADR 042, mechanisms B to E)
 *
 * From the run log: time per tier against its budget, how much `verify:fast` chose, escapes, commits
 * without a fast run, flaky tests, the slowest tests of the last full run and the coverage map's age.
 * The end-of-session summary quotes it (mechanism D).
 */
import { execFileSync } from 'node:child_process';
import { join } from 'node:path';
import { checkEscapes, flakyTests, slowest } from './test-impact/analysis';
import { readMap } from './test-impact/gather';
import { BUDGET_SECONDS, budgetScale, MAX_MAP_AGE } from './test-impact/paths';
import { readRuns, type RunRecord } from './test-impact/runlog';

const repo = join(import.meta.dirname, '..');
const runs = readRuns();
const days = 30;
const since = new Date(Date.now() - days * 86_400_000).toISOString();
const recent = runs.filter((r) => r.at >= since);
const median = (xs: number[]) => {
  const s = [...xs].sort((a, b) => a - b);
  return s.length ? (s[Math.floor((s.length - 1) / 2)] as number) : 0;
};
const fmt = (s: number) => (s >= 90 ? `${(s / 60).toFixed(1)} min` : `${s} s`);
const lines: string[] = [`Test report (last ${days} days, ${recent.length} runs on record)`, ''];

for (const tier of ['fast', 'full'] as const) {
  const rs = recent.filter((r) => r.tier === tier);
  const budget = BUDGET_SECONDS[tier] * budgetScale();
  if (!rs.length) {
    lines.push(`${tier}: no runs yet`);
    continue;
  }
  const last5 = rs.slice(-5).map((r) => r.seconds);
  const first5 = rs.slice(0, 5).map((r) => r.seconds);
  const over = rs.filter((r) => r.seconds > r.budget).length;
  const failed = rs.filter((r) => r.failedSteps.length).length;
  lines.push(`${tier}: ${rs.length} runs, median ${fmt(median(rs.map((r) => r.seconds)))} (budget ${fmt(budget)}), recent median ${fmt(median(last5))} vs earliest ${fmt(median(first5))}; ${over} over budget; ${failed} failed`);
  if (tier === 'fast') {
    const modes = new Map<string, number>();
    for (const r of rs) modes.set(r.mode ?? '?', (modes.get(r.mode ?? '?') ?? 0) + 1);
    const some = rs.filter((r) => r.mode === 'some' && r.total);
    const share = some.length ? Math.round((100 * some.reduce((a, r) => a + (r.chosenCount ?? 0) / (r.total ?? 1), 0)) / some.length) : 0;
    lines.push(`  choices: ${[...modes].map(([m, n]) => `${m} ${n}`).join(', ')}; when choosing, ${share}% of the suite on average`);
  } else {
    const last = rs[rs.length - 1] as RunRecord;
    const count = new Set(last.results.map((r) => `${r.project}|${r.id}`)).size;
    const firstCount = new Set((rs[0] as RunRecord).results.map((r) => `${r.project}|${r.id}`)).size;
    lines.push(`  end-to-end runs: ${count} now, ${firstCount} at the start of the period`);
  }
}

lines.push('', 'Escapes (A): failed in a full run, not chosen by verify:fast');
let escapes = 0;
let unverified = 0;
for (const full of recent.filter((r) => r.tier === 'full')) {
  const e = checkEscapes(full, runs);
  if (e.noFastRun) unverified++;
  for (const x of e.escapes) {
    escapes++;
    lines.push(`  ${full.at.slice(0, 10)} ${full.commit.slice(0, 7)} ${x.id} “${x.title}”`);
  }
}
if (!escapes) lines.push('  none');
lines.push(`Commits without a verify:fast run: ${unverified}`);

const flaky = flakyTests(runs, new Date(), days);
lines.push('', 'Flaky tests (C): failed and passed on the same code');
if (!flaky.length) lines.push('  none');
for (const f of flaky) lines.push(`  ${f.id} (${f.project}) “${f.title}”: ${f.failures}×, last ${f.lastSeen.slice(0, 10)}`);

const lastFull = [...runs].reverse().find((r) => r.tier === 'full');
lines.push('', 'Slowest end-to-end tests in the last full run');
const slow = slowest(lastFull);
if (!slow.length) lines.push('  no full run yet');
for (const t of slow) lines.push(`  ${(t.duration / 1000).toFixed(1)} s  ${t.id} (${t.project}) “${t.title}”`);

const map = readMap();
lines.push('');
if (!map) lines.push('Coverage map: none yet (run npm run verify:commit)');
else {
  let age: string;
  try {
    age = execFileSync('git', ['rev-list', '--count', `${map.commit}..HEAD`], { cwd: repo, encoding: 'utf8' }).trim();
  } catch {
    age = 'not an ancestor of HEAD';
  }
  lines.push(`Coverage map: ${map.tests.length} tests, recorded ${map.recordedAt.slice(0, 16).replace('T', ' ')} on ${map.machine} at ${map.commit.slice(0, 7)}, ${age} commits old (limit ${MAX_MAP_AGE})`);
}
console.log(lines.join('\n'));
