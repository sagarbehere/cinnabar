/**
 * npm run spec:check [-- --staged | --no-diff | --message-file <file>]
 * npm run phase:exit   (also requires tests for every ID of the current phase)
 *
 * `--message-file` is the commit-msg hook: the staged change against that message, strictly (ADR 046).
 * `--no-diff` skips the diff rule (the pre-commit hook, where the message doesn't exist yet).
 *
 * 1. Spec IDs ↔ tests (see scripts/spec-check/lib.ts and docs/README.md).
 * 2. Diff rule: spec and code change together. An error in the commit-msg hook (`--message-file`),
 *    judged against the commit's own message, which may waive it; a warning otherwise, where there is no message yet.
 */
import { readdirSync, readFileSync } from 'node:fs';
import { lastReviewDate, phaseExitProblem } from './arch/periodic';
import { changedPaths, changesAgainstHead, git, commitExists } from './lib/git';
import { readPaths, readSources, specTestPaths } from './lib/paths';
import { checkDiff, checkSpec, diffMode, type Report } from './spec-check/lib';

function diffReport(): Report {
  const empty: Report = { errors: [], warnings: [], info: [] };
  const mode = diffMode(process.argv);
  if (mode.kind === 'none' || !commitExists('HEAD')) return empty;
  const staged = () => changedPaths('HEAD', 'index').map((c) => c.path);
  if (mode.kind === 'message') return checkDiff(staged(), readFileSync(mode.file, 'utf8'), true);
  return checkDiff(mode.kind === 'staged' ? staged() : changesAgainstHead().map((c) => c.path), '', false);
}

/** ADR 046: leaving a phase needs an architecture review dated on or after the day the phase began. */
function phaseExitReview(): string[] {
  if (!process.argv.includes('--phase-exit')) return [];
  const began = git(['log', '-1', '--format=%cs', '--', 'docs/status.json']);
  const problem = phaseExitProblem(began, lastReviewDate(readdirSync('docs/reviews')));
  return problem ? [problem] : [];
}

const status = JSON.parse(readFileSync('docs/status.json', 'utf8')) as { phase: number };
const strictCurrent = process.argv.includes('--phase-exit');
const tests = readPaths('.', specTestPaths('.'));
const spec = checkSpec(readSources('.', ['docs/spec/*.md']), tests, status.phase, { strictCurrent });
const diff = diffReport();

const errors = [...spec.errors, ...diff.errors, ...phaseExitReview()];
for (const w of [...spec.warnings, ...diff.warnings]) console.warn(`warning: ${w}`);
for (const i of [...spec.info, ...diff.info]) console.log(`spec:check: ${i}`);
if (errors.length > 0) {
  for (const e of errors) console.error(`error: ${e}`);
  console.error(`spec:check failed with ${errors.length} error(s)`);
  process.exit(1);
}
