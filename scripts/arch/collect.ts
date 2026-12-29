/**
 * Runs the structural checks (ADR 046) and turns their findings into counts per rule and file:
 * ESLint (eslint.arch.config.js), stylelint (stylelint.arch.config.js), dependency-cruiser
 * (.dependency-cruiser.arch.mjs), jscpd (duplicated lines), knip (unused code) and the ownership
 * signatures. A tool that fails to run is an error, never an empty result.
 */
import { spawnSync } from 'node:child_process';
import { availableParallelism, totalmem } from 'node:os';
import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { add, overBy, type Counts } from './baseline';
import { INFRA_CODE, isSpecTest, readPaths, readSources, specTestPaths, TESTS_TS } from '../lib/paths';
import picomatch from 'picomatch';
import { changesAgainstHead, git } from '../lib/git';
import { e2eOnlyIds, filesAtHead, leftE2eOnly, type LeftE2eOnly, type SpecIdAt, type SpecTree } from './e2e-only';
import { scanFile, suppressions, type Hit } from './scan';
import { SIGNATURES } from './signatures';
import { TYPE_AWARE_ONLY } from '../../eslint.arch.config.js';
import { tempDir } from '../lib/temp-dir';
import { freePercentNow, STOP_MIN_FREE_PERCENT } from '../test-impact/memory';

/**
 * Rules only the full run checks (ADR 122): verify:fast sets `ARCH_FAST=1`, and eslint.arch.config.js
 * leaves out its type-aware blocks; derived from them, so the two can't disagree (review F2 of 448b139).
 */
export const FULL_RUN_ONLY = TYPE_AWARE_ONLY.map((rule) => `eslint/${rule}`);

/**
 * A reasoned `eslint-disable` for a rule verify:fast's pass leaves out reads as unused there, since the rule didn't
 * run (R-121's first exceptions to `no-floating-promises`); the full run checks the directive as any other.
 */
export function leftOutDirective(message: string, fast = process.env.ARCH_FAST === '1'): boolean {
  const rule = /^Unused eslint-disable directive \(no problems were reported from '([^']+)'\)/.exec(message)?.[1];
  return fast && rule !== undefined && TYPE_AWARE_ONLY.includes(rule);
}

export interface Collected {
  counts: Counts;
  exceptions: Hit[];
}

/** Runs a tool and returns its stdout (or stderr, for tools that report there). */
function tool(repo: string, args: string[], output: 'stdout' | 'stderr' = 'stdout'): string {
  const r = spawnSync('npx', args, { cwd: repo, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024 });
  const text = output === 'stdout' ? r.stdout : r.stderr;
  if (r.error || !text?.trim())
    throw new Error(`arch:check: \`npx ${args.join(' ')}\` produced no report (exit ${r.status}).\n${r.stderr ?? ''}`);
  return text;
}

const rel = (repo: string, path: string) => relative(repo, path).replaceAll('\\', '/');
const json = <T>(text: string): T => JSON.parse(text.slice(text.search(/[[{]/))) as T;

/**
 * ESLint's memory in `arch:check`'s type-aware pass, rounded up from 25 GB at ten threads and 12.5 GB at four
 * (2026-12-07): a base and a share for each thread (ADR 267).
 */
const ESLINT_BASE_GB = 5;
const ESLINT_GB_PER_THREAD = 2.5;

/**
 * ESLint's threads in `arch:check`: the cores but four, which leaves cores for the checks the full run runs beside it
 * (206 s on one thread, 66 s on ten, 14 cores, 2026-11-01), and no more than the free memory holds above ADR 252's
 * stop line (ADR 267); at least one.
 */
export function eslintThreads(cores: number, freeGb: number, totalGb: number): number {
  const spare = freeGb - (totalGb * STOP_MIN_FREE_PERCENT) / 100 - ESLINT_BASE_GB;
  return Math.max(1, Math.min(cores - 4, Math.floor(spare / ESLINT_GB_PER_THREAD)));
}

/** The threads for this machine now: its cores and its free memory, read once as the pass starts (ADR 267). */
function eslintThreadsNow(): number {
  const totalGb = totalmem() / 1024 ** 3;
  return eslintThreads(availableParallelism(), (totalGb * freePercentNow()) / 100, totalGb);
}

/** The code files at the repository's root (its tool configs), which ESLint reads beside the four directories. */
export const rootCodeFiles = (names: readonly string[]): string[] =>
  names.filter((n) => /\.[cm]?[jt]s$/.test(n)).sort();

/**
 * The folders every tool reads: the code, its tests and scripts, and `infra`, whose relay is deployed and run: code that
 * ships from outside a package's `src` is held to the same rules.
 */
const CODE_DIRS = ['apps', 'packages', 'scripts', 'tests', 'infra'];

function eslint(repo: string, counts: Counts): void {
  const report = json<{ filePath: string; messages: { ruleId: string | null; message: string }[] }[]>(
    tool(repo, [
      'eslint',
      '-c',
      'eslint.arch.config.js',
      '-f',
      'json',
      '--concurrency',
      String(eslintThreadsNow()),
      ...CODE_DIRS,
      ...rootCodeFiles(readdirSync(repo)), // the configs: the comment rule (ADR 215) reads them; no other rule matches them
    ]),
  );
  for (const f of report) {
    for (const m of f.messages) {
      if (m.ruleId === null && leftOutDirective(m.message)) continue;
      if (m.ruleId === null) throw new Error(`arch:check: ESLint couldn't parse ${f.filePath}: ${m.message}`);
      add(counts, `eslint/${m.ruleId}`, rel(repo, f.filePath), overBy(m.message));
    }
  }
}

function stylelint(repo: string, counts: Counts): void {
  const report = json<{ source: string; warnings: { rule: string }[] }[]>(
    tool(
      repo,
      ['stylelint', 'packages/**/*.{css,vue}', 'apps/**/*.vue', '--config', 'stylelint.arch.config.js', '-f', 'json'],
      'stderr',
    ),
  );
  for (const f of report) for (const w of f.warnings) add(counts, `stylelint/${w.rule}`, rel(repo, f.source));
}

function depcruise(repo: string, counts: Counts): void {
  const report = json<{ summary: { violations: { rule: { name: string }; from: string }[] } }>(
    tool(repo, [
      'depcruise',
      ...CODE_DIRS.filter((d) => d !== 'tests'),
      '--config',
      '.dependency-cruiser.arch.mjs',
      '--output-type',
      'json',
    ]),
  );
  for (const v of report.summary.violations) add(counts, `deps/${v.rule.name}`, v.from);
}

/** What jscpd skips: build output and data, never tests (ADR 046; ADR 123 decision 2, R-100: unit tests included). */
export const JSCPD_IGNORE = [
  '**/node_modules/**',
  '**/dist/**',
  '**/generated/**',
  '**/__snapshots__/**',
  '**/*.json',
  '**/*.md',
  '**/src-tauri/target/**',
];

function jscpd(repo: string, counts: Counts): void {
  using dir = tempDir('arch-jscpd');
  tool(
    repo,
    [
      'jscpd',
      ...CODE_DIRS,
      '--min-lines',
      '8',
      '--min-tokens',
      '60',
      '--silent',
      '--ignore',
      JSCPD_IGNORE.join(','),
      '--reporters',
      'json',
      '--output',
      dir.path,
    ],
    'stdout',
  );
  const report = JSON.parse(readFileSync(join(dir.path, 'jscpd-report.json'), 'utf8')) as {
    duplicates: {
      firstFile: { name: string; start: number; end: number };
      secondFile: { name: string; start: number; end: number };
    }[];
  };
  for (const d of report.duplicates) {
    for (const side of [d.firstFile, d.secondFile]) add(counts, 'dup/jscpd', side.name, side.end - side.start + 1);
  }
}

function knip(repo: string, counts: Counts): void {
  const report = json<{ issues: Record<string, unknown>[] }>(
    tool(repo, ['knip', '--reporter', 'json', '--no-exit-code']),
  );
  for (const issue of report.issues) {
    const file = String(issue.file);
    for (const [kind, value] of Object.entries(issue)) {
      const n = Array.isArray(value)
        ? value.length
        : value && typeof value === 'object'
          ? Object.keys(value).length
          : 0;
      if (kind !== 'file' && kind !== 'owners') add(counts, `unused/${kind}`, file, n);
    }
  }
}

// Infra's code, and the spec's and infra's Markdown for the signatures that name them (desktop-app-wording): only a
// scope naming `.md` reads the Markdown.
const SOURCES = [
  '*.config.ts',
  'packages/*/src/**/*.{ts,vue,css}',
  'apps/*/src/**/*.{ts,vue}',
  'scripts/**/*.{ts,mjs}',
  TESTS_TS,
  INFRA_CODE,
  'docs/spec/*.md',
  'infra/**/*.md',
];

/** Ownership signatures (counted) and every reasoned exception, by rule. */
function signatures(repo: string, counts: Counts): Hit[] {
  const exceptions: Hit[] = [];
  for (const { path: file, content: text } of readSources(repo, SOURCES)) {
    const r = scanFile(file, text, SIGNATURES);
    for (const h of r.hits) add(counts, h.rule, h.file);
    exceptions.push(...r.exceptions, ...suppressions(file, text));
  }
  return exceptions;
}

/** Only the exceptions, without running the tools (for npm run test:report). */
export const exceptionsOnly = (repo: string): Hit[] => signatures(repo, {});

const SPEC_GLOBS = ['docs/spec/*.md'];
const specTree = (repo: string): SpecTree => ({
  spec: readSources(repo, SPEC_GLOBS),
  tests: readPaths(repo, specTestPaths(repo)),
});

/** ADR 046, decision 6: spec IDs whose only tests are end-to-end, counted per spec file; the count a change to docs/spec alone can move (R-101). */
export const E2E_ONLY_RULE = 'tests/e2e-only-spec-id';

/** The spec IDs e2e-only in the working tree, for `arch:check`'s line naming them. */
export const e2eOnlyNow = (repo: string): SpecIdAt[] => e2eOnlyIds(specTree(repo));

function e2eOnly(repo: string, counts: Counts): void {
  for (const id of e2eOnlyIds(specTree(repo))) add(counts, E2E_ONLY_RULE, id.file);
}

/**
 * The rules a run left out, which keep the baseline's counts (`keepRules`): verify:fast's pass leaves
 * the type-aware ones to the full run (ADR 122); a change to docs/spec alone counts only its own (R-101).
 */
export function rulesLeftOut(baseline: Counts, run: { fast: boolean; specOnly: boolean }): string[] {
  if (run.specOnly) return Object.keys(baseline).filter((rule) => rule !== E2E_ONLY_RULE);
  return run.fast ? FULL_RUN_ONLY : [];
}

/** [R-101] Only the spec's own counts, for a change to docs/spec alone (`npm run arch:spec`): the e2e-only rule, and the signatures that read the spec (review F1 of d1a41a7). */
export function collectSpecOnly(repo: string): Collected {
  const counts: Counts = {};
  e2eOnly(repo, counts);
  for (const { path: file, content: text } of readSources(repo, SPEC_GLOBS))
    for (const h of scanFile(file, text, SIGNATURES).hits) add(counts, h.rule, h.file);
  return { counts, exceptions: [] };
}

/** The signatures' rules whose scope covers the spec (`desktop-app-wording`, R-487): counted on a spec-only run, in the spec's files. */
export const SPEC_SIGNATURE_RULES = SIGNATURES.filter((s) => picomatch.isMatch('docs/spec/ui.md', s.scope)).map(
  (s) => `owner/${s.id}`,
);

/**
 * A spec-only run's counts: the baseline's for every rule it left out (`keepRules`), but the spec's files of a rule that
 * reads the spec, counted now; that rule's other files keep the baseline's.
 */
export function specOnlyCounts(kept: Counts, scanned: Counts): Counts {
  const out: Counts = { ...kept };
  for (const rule of SPEC_SIGNATURE_RULES) {
    const others = Object.fromEntries(
      Object.entries(kept[rule] ?? {}).filter(([file]) => !picomatch.isMatch(file, SPEC_GLOBS)),
    );
    const merged = { ...others, ...scanned[rule] };
    if (Object.keys(merged).length) out[rule] = merged;
    else delete out[rule];
  }
  return out;
}

/** ADR 115: the spec IDs e2e-only in HEAD and not in the working tree, with the tests that now cite each. */
export function leftSinceHead(repo: string): LeftE2eOnly[] {
  const now = specTree(repo);
  const changes = changesAgainstHead(repo);
  const atHead = (path: string) => git(['show', `HEAD:${path}`], { cwd: repo, raw: true });
  const head = {
    spec: filesAtHead(now.spec, changes, atHead, picomatch(SPEC_GLOBS)),
    tests: filesAtHead(now.tests, changes, atHead, isSpecTest),
  };
  return leftE2eOnly(head, now);
}

export function collect(repo: string): Collected {
  const counts: Counts = {};
  eslint(repo, counts);
  stylelint(repo, counts);
  depcruise(repo, counts);
  jscpd(repo, counts);
  knip(repo, counts);
  e2eOnly(repo, counts);
  return { counts, exceptions: signatures(repo, counts) };
}
