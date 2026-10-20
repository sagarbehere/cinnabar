/**
 * npm run test:report    how the tests are doing (ADR 042, mechanisms B to E)
 *
 * From the run log: time per tier and its trend (the fast tier against its budget when it chose some
 * tests, ADR 045), how much `verify:fast` chose, escapes, commits without a fast run, flaky tests,
 * tests that got slower, the slowest tests of the last full run and the coverage map's age.
 * The end-of-session summary quotes it (mechanism D).
 */
import { join } from 'node:path';
import { architectureReport } from './arch/report';
import { daysBefore, median, REPORT_DAYS } from './lib/stats';
import { checkEscapes, e2eCost, endToEndRuns, fastTrends, SLOWER_TREND, flakyTests, notStartedNote, slowerTests, slowest, stepTrends } from './test-impact/analysis';
import { mapAge, readMap } from './test-impact/gather';
import { MAX_MAP_AGE, SLOWER_FACTOR, SLOWER_MIN_MS } from './test-impact/paths';
import { readRuns, type RunRecord } from './test-impact/runlog';

const repo = join(import.meta.dirname, '..');
const runs = readRuns();
const days = REPORT_DAYS;
const since = daysBefore(new Date());
const recent = runs.filter((r) => r.at >= since);
const fmt = (s: number) => (s >= 90 ? `${(s / 60).toFixed(1)} min` : `${s} s`);
const lines: string[] = [`Test report (last ${days} days, ${recent.length} runs on record)`, ''];

for (const tier of ['fast', 'full'] as const) {
  // A docs-only full run is a unit-test run (ADR 048): it would read as an end-to-end run of 0 tests.
  const rs = tier === 'full' ? endToEndRuns(recent) : recent.filter((r) => r.tier === tier);
  if (!rs.length) {
    lines.push(`${tier}: no runs yet`);
    continue;
  }
  const last5 = rs.slice(-5).map((r) => r.seconds);
  const first5 = rs.slice(0, 5).map((r) => r.seconds);
  const failed = rs.filter((r) => r.failedSteps.length).length;
  lines.push(`${tier}: ${rs.length} runs, median ${fmt(median(rs.map((r) => r.seconds)))}, recent median ${fmt(median(last5))} vs earliest ${fmt(median(first5))}; ${failed} failed`);
  if (tier === 'fast') {
    // ADR 122: no fixed budget; each kind of choice against its own median, the last week against the period.
    for (const t of fastTrends(rs, new Date())) {
      const recent = t.recent === null ? 'too few runs in the last week' : `last week ${fmt(t.recent)}`;
      lines.push(`  ${t.mode}: ${t.runs} runs, median ${fmt(t.median)}, ${recent}${t.slower ? ` — SLOWER (over ${SLOWER_TREND}× the median): look at what changed` : ''}`);
    }
    const modes = new Map<string, number>();
    for (const r of rs) modes.set(r.mode ?? '?', (modes.get(r.mode ?? '?') ?? 0) + 1);
    const some = rs.filter((r) => r.mode === 'some' && r.total);
    const share = some.length ? Math.round((100 * some.reduce((a, r) => a + (r.chosenCount ?? 0) / (r.total ?? 1), 0)) / some.length) : 0;
    lines.push(`  choices: ${[...modes].map(([m, n]) => `${m} ${n}`).join(', ')}; when choosing, ${share}% of the suite on average`);
  } else {
    const last = rs[rs.length - 1] as RunRecord;
    const count = new Set(last.results.map((r) => `${r.project}|${r.id}`)).size;
    const firstCount = new Set((rs[0] as RunRecord).results.map((r) => `${r.project}|${r.id}`)).size;
    // R-191: each test's own time, not the run's wall time over the test count (which mixed in every other step).
    const cost = (r: RunRecord) => {
      const c = e2eCost(r);
      return c ? `${c.tests} ran, ${fmt(Math.round(c.summed))} summed, median ${c.median.toFixed(1)} s each` : 'none ran';
    };
    lines.push(`  docs-only full runs (unit tests only): ${recent.filter((r) => r.tier === 'full').length - rs.length}`);
    lines.push(`  end-to-end tests: ${count} now, ${firstCount} at the start of the period (no total budget)`);
    lines.push(`  their cost: now ${cost(last)}; at the start ${cost(rs[0] as RunRecord)}`);
    const steps = stepTrends(rs);
    lines.push(steps.length ? `  steps (median of the first and last five timed runs): ${steps.map((s) => `${s.name} ${fmt(s.first)} → ${fmt(s.last)}${s.runs < 10 ? ` (few timed runs yet: ${s.runs}; the ends overlap)` : ''}`).join(', ')}` : '  steps: not timed yet (full runs time each step since R-191)');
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
const notStarted = notStartedNote(recent.flatMap((r) => r.results));
if (notStarted) lines.push(`Note: ${notStarted}`);

// ADR 045: tests that got slower, in the last full run on each machine.
lines.push('', `Slower than usual (E): over ${SLOWER_FACTOR}× and ${SLOWER_MIN_MS / 1000} s longer, last full run per machine`);
let slowerCount = 0;
for (const machine of new Set(endToEndRuns(recent).map((r) => r.machine))) {
  const last = endToEndRuns(runs).reverse().find((r) => r.machine === machine) as RunRecord;
  for (const s of slowerTests(last, runs.slice(0, runs.indexOf(last)), SLOWER_FACTOR, SLOWER_MIN_MS)) {
    slowerCount++;
    lines.push(`  ${machine} ${last.commit.slice(0, 7)} ${s.id} (${s.project}) “${s.title}”: ${(s.duration / 1000).toFixed(1)} s, usually ${(s.usual / 1000).toFixed(1)} s`);
  }
}
if (!slowerCount) lines.push('  none');

const lastFull = endToEndRuns(runs).at(-1);
lines.push('', 'Slowest end-to-end tests in the last full run');
const slow = slowest(lastFull);
if (!slow.length) lines.push('  no full run yet');
for (const t of slow) lines.push(`  ${(t.duration / 1000).toFixed(1)} s  ${t.id} (${t.project}) “${t.title}”`);

const map = readMap();
lines.push('');
if (!map) lines.push('Coverage map: none yet (run npm run verify:commit)');
else {
  const age = mapAge(repo, map.commit) ?? 'not an ancestor of HEAD';
  lines.push(`Coverage map: ${map.tests.length} tests, recorded ${map.recordedAt.slice(0, 16).replace('T', ' ')} on ${map.machine} at ${map.commit.slice(0, 7)}, ${age} commits old (limit ${MAX_MAP_AGE})`);
}
lines.push('', ...architectureReport(repo, new Date().toISOString().slice(0, 10)));
console.log(lines.join('\n'));
