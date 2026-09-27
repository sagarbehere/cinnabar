/**
 * npm run spec:check [-- --staged]
 * npm run phase:exit   (also requires tests for every ID of the current phase)
 *
 * 1. Spec IDs ↔ tests (see scripts/spec-check/lib.ts and docs/README.md).
 * 2. Diff rule: spec and code change together. A warning locally; on CI (CI=true) an error
 *    unless a commit in the range has a `no-spec-change: <reason>` line.
 *    CI range: SPEC_CHECK_BASE..HEAD (defaults to HEAD~1).
 */
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import fg from 'fast-glob';
import { checkDiff, checkSpec, type Report, type SourceFile } from './spec-check/lib';

const TEST_GLOBS = ['packages/*/src/**/*.test.ts', 'apps/*/src/**/*.test.ts', 'tests/**/*.{test,spec}.ts'];

function load(globs: string[]): SourceFile[] {
  return fg
    .sync(globs, { ignore: ['**/node_modules/**'] })
    .sort()
    .map((path) => ({ path, content: readFileSync(path, 'utf8') }));
}

function git(...args: string[]): string {
  try {
    return execFileSync('git', args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
  } catch {
    return '';
  }
}

function lines(text: string): string[] {
  return text.split('\n').filter(Boolean);
}

function diffReport(): Report {
  const empty: Report = { errors: [], warnings: [], info: [] };
  if (!git('rev-parse', '--verify', 'HEAD')) return empty; // no commits yet

  if (process.env.CI) {
    const base = process.env.SPEC_CHECK_BASE || 'HEAD~1';
    if (/^0+$/.test(base) || !git('rev-parse', '--verify', `${base}^{commit}`)) return empty;
    const changed = lines(git('diff', '--name-only', `${base}...HEAD`));
    return checkDiff(changed, git('log', '--format=%B', `${base}..HEAD`), true);
  }

  const changed = process.argv.includes('--staged')
    ? lines(git('diff', '--cached', '--name-only'))
    : [...lines(git('diff', '--name-only', 'HEAD')), ...lines(git('ls-files', '--others', '--exclude-standard'))];
  return checkDiff(changed, '', false);
}

const status = JSON.parse(readFileSync('docs/status.json', 'utf8')) as { phase: number };
const strictCurrent = process.argv.includes('--phase-exit');
const spec = checkSpec(load(['docs/spec/*.md']), load(TEST_GLOBS), status.phase, { strictCurrent });
const diff = diffReport();

const errors = [...spec.errors, ...diff.errors];
for (const w of [...spec.warnings, ...diff.warnings]) console.warn(`warning: ${w}`);
for (const i of [...spec.info, ...diff.info]) console.log(`spec:check: ${i}`);
if (errors.length > 0) {
  for (const e of errors) console.error(`error: ${e}`);
  console.error(`spec:check failed with ${errors.length} error(s)`);
  process.exit(1);
}
