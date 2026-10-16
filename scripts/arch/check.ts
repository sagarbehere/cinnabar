/**
 * npm run arch:check     the structural checks against the ratchet baseline (ADR 046)
 * npm run arch:ratchet   lower the baseline to today's counts after a fix (it never raises it)
 *
 * Fails when any rule's count for any file is above scripts/arch/baseline.json: new code meets every
 * rule from its first commit. The baseline itself is checked against the committed one
 * (scripts/arch/allowance.ts), whatever route changed it.
 *
 *   --raise <rule> --adr NNN  take on a rule's current violations; only with an accepted ADR naming the rule
 *   --init                    write the first baseline (refuses if one exists)
 *   --spec-only               only the count a change to docs/spec can move, the e2e-only spec IDs (R-101; `npm run arch:spec`)
 */
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { git } from '../lib/git';
import { waitForFullRun } from '../test-impact/tier-lock';
import { maxCounts, raiseProblems, unjustifiedRaises, type Raise } from './allowance';
import { describe, increases, keepRules, ratchet, sorted, type Counts } from './baseline';
import { collect, collectSpecOnly, FULL_RUN_ONLY, leftSinceHead, rulesLeftOut, type Collected } from './collect';
import { describeLeft } from './e2e-only';
import { SIGNATURES } from './signatures';

const repo = join(import.meta.dirname, '../..');
const BASELINE = 'scripts/arch/baseline.json';
const RAISES = 'scripts/arch/raises.json';
const arg = (name: string, offset = 1) => (process.argv.includes(name) ? process.argv[process.argv.indexOf(name) + offset] : undefined);

const save = (counts: Counts) => writeFileSync(join(repo, BASELINE), `${JSON.stringify(sorted(counts), null, 2)}\n`);
const committed = (ref: string, path: string) => git(['show', `${ref}:${path}`], { cwd: repo, allowFail: true });

function parseBaseline(text: string, where: string): Counts {
  if (text.includes('<<<<<<<')) {
    throw new Error(`arch:check: ${where} has merge-conflict markers. Take the side that recorded a raise in ${RAISES} if either did (otherwise either side: \`git checkout --ours ${BASELINE}\`), then run \`npm run arch:ratchet\`. If both sides raised, re-run the other side's --raise. See docs/architecture.md §6.`);
  }
  return JSON.parse(text) as Counts;
}

const readRaises = (text: string | null): Raise[] => (text ? (JSON.parse(text) as Raise[]) : []);
const raisesOnDisk = () => readRaises(existsSync(join(repo, RAISES)) ? readFileSync(join(repo, RAISES), 'utf8') : null);

function adrText(adr: string): string | null {
  const file = readdirSync(join(repo, 'docs/adr')).find((f) => f.startsWith(`${adr.padStart(3, '0')}-`));
  return file ? readFileSync(join(repo, 'docs/adr', file), 'utf8') : null;
}

/** The baseline on disk against the committed one (both parents during a merge), and new raises against their ADRs. */
function baselineProblems(onDisk: Counts): string[] {
  const head = committed('HEAD', BASELINE);
  if (head === null) return [];
  const merge = committed('MERGE_HEAD', BASELINE);
  const reference = maxCounts(parseBaseline(head, 'the committed baseline'), merge === null ? null : parseBaseline(merge, 'the merged baseline'));
  const before = new Set(readRaises(committed('HEAD', RAISES)).map((r) => JSON.stringify(r)));
  const fresh = raisesOnDisk().filter((r) => !before.has(JSON.stringify(r)));
  const raiseErrors = fresh.flatMap((r) => raiseProblems(r, adrText(r.adr)).map((p) => `raise of ${r.rule}: ${p}`));
  return [...raiseErrors, ...unjustifiedRaises(onDisk, reference, fresh)];
}

function explain(rule: string): string {
  const owner = SIGNATURES.find((s) => `owner/${s.id}` === rule)?.owner;
  return owner ? `use ${owner}` : 'see docs/architecture.md (and §7 for a reasoned exception)';
}

/** Reasoned exceptions by rule; three or more for one rule means the rule may be wrong (ADR 046, decision 8). */
function reportExceptions(exceptions: Collected['exceptions']): void {
  const byRule = new Map<string, number>();
  for (const e of exceptions) byRule.set(e.rule, (byRule.get(e.rule) ?? 0) + 1);
  for (const [rule, n] of [...byRule].sort()) {
    console.log(`arch:check: ${n} reasoned exception(s) to ${rule}${n >= 3 ? ': three or more, so consider proposing a change to the rule (ADR 046, decision 8)' : ''}`);
  }
}

function raise(baseline: Counts, counts: Counts): number {
  const rule = arg('--raise') as string;
  const adr = arg('--adr');
  const entry: Raise = { rule, adr: adr ?? '', date: new Date().toISOString().slice(0, 10) };
  const problems = adr ? raiseProblems(entry, adrText(adr)) : ['--raise needs --adr <number of an accepted ADR that names the rule>'];
  if (problems.length) {
    for (const p of problems) console.error(`arch:check: ${p}`);
    return 1;
  }
  writeFileSync(join(repo, RAISES), `${JSON.stringify([...raisesOnDisk(), entry], null, 2)}\n`);
  save({ ...baseline, [rule]: { ...baseline[rule], ...counts[rule] } });
  console.log(`arch:check: ${rule} raised to today's counts, citing ADR ${adr} (recorded in ${RAISES}).`);
  return 0;
}

function check(baseline: Counts, all: Collected): number {
  const fast = process.env.ARCH_FAST === '1';
  if (fast) console.log(`arch:check: verify:fast's pass: ${FULL_RUN_ONLY.join(', ')} left to the full run (ADR 122).`);
  const left = rulesLeftOut(baseline, { fast, specOnly });
  const collected = left.length ? { ...all, counts: keepRules(all.counts, baseline, left) } : all;
  const up = increases(baseline, collected.counts);
  for (const i of up) console.error(`arch:check: ${i.rule} in ${i.file}: ${i.current} (baseline ${i.baseline}); ${explain(i.rule)}`);
  if (up.length) {
    console.error(`arch:check failed: ${up.length} rule/file count(s) went up. Fix them, or write a reasoned exception (docs/architecture.md §7). Code moved into a new file meets every rule.`);
    return 1;
  }
  const lowered = ratchet(baseline, collected.counts);
  const ratcheting = process.argv.includes('--ratchet');
  const below = JSON.stringify(sorted(lowered)) !== JSON.stringify(sorted(baseline));
  if (ratcheting) save(lowered);
  reportExceptions(collected.exceptions);
  // ADR 115: name the spec IDs leaving the e2e-only list, so the author reads their tests before the count goes down.
  if (below) for (const line of describeLeft(leftSinceHead(repo))) console.log(line);
  if (below && !ratcheting) {
    // Slack left in the baseline would let a file get worse again unnoticed: lower it in the same commit.
    console.error('arch:check failed: some counts are below the baseline. Run `npm run arch:ratchet` and commit the lower baseline with this change.');
    return 1;
  }
  console.log(`arch:check: within the baseline${below ? '; the baseline is lowered' : ''}. Now: ${describe(collected.counts)}.`);
  return 0;
}

const specOnly = process.argv.includes('--spec-only');

function main(): number {
  if (specOnly && (process.argv.includes('--init') || arg('--raise'))) {
    console.error('arch:check: --spec-only counts one rule; --init and --raise need every rule (review F2 of 4872cd0).');
    return 1;
  }
  const collected = specOnly ? collectSpecOnly(repo) : collect(repo);
  const path = join(repo, BASELINE);
  if (process.argv.includes('--init')) {
    if (existsSync(path)) {
      console.error('arch:check: a baseline already exists; it can only be lowered.');
      return 1;
    }
    save(collected.counts);
    console.log(`arch:check: first baseline written: ${describe(collected.counts)}.`);
    return 0;
  }
  const baseline = parseBaseline(readFileSync(path, 'utf8'), BASELINE);
  if (arg('--raise')) return raise(baseline, collected.counts);
  const problems = baselineProblems(baseline);
  for (const p of problems) console.error(`arch:check: the baseline was raised: ${p}`);
  if (problems.length) {
    console.error('arch:check failed: the baseline can only go down, except by a raise that cites an accepted ADR.');
    return 1;
  }
  return check(baseline, collected);
}

await waitForFullRun('arch:check'); // ADR 085: never beside a full run on this machine
process.exit(main());
