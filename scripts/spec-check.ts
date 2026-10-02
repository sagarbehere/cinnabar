/**
 * npm run spec:check [-- --staged | --no-diff | --message-file <file>]
 * npm run phase:exit   (also requires tests for every ID of the current phase)
 *
 * `--message-file` is the commit-msg hook: the staged change against that message, strictly (ADR 046).
 * `--no-diff` skips the diff rule (the pre-commit hook, where the message doesn't exist yet).
 *
 * 1. Spec IDs ↔ tests (see scripts/spec-check/lib.ts and docs/README.md).
 * 2. Diff rule: spec and code change together. An error in the commit-msg hook (`--message-file`)
 *    and on CI (CI=true), where each commit of SPEC_CHECK_BASE..HEAD (default HEAD~1) is judged
 *    against its own message (Q21); a warning otherwise, where there is no message yet.
 */
import { readdirSync, readFileSync } from 'node:fs';
import fg from 'fast-glob';
import { lastReviewDate, phaseExitProblem } from './arch/periodic';
import { git as runGit } from './lib/git';
import { TEST_GLOBS } from './lib/paths';
import { checkCommits, checkDiff, checkSpec, type Report, type SourceFile } from './spec-check/lib';


function load(globs: string[]): SourceFile[] {
  return fg
    .sync(globs, { ignore: ['**/node_modules/**'] })
    .sort()
    .map((path) => ({ path, content: readFileSync(path, 'utf8') }));
}

/** git from the repo root; `allowFail` answers '' instead of throwing. */
const git = (args: string[], allowFail = false): string => (allowFail ? runGit(args, { allowFail }) ?? '' : runGit(args));

function lines(text: string): string[] {
  return text.split('\n').filter(Boolean);
}

function arg(name: string): string | undefined {
  const i = process.argv.indexOf(name);
  return i === -1 ? undefined : process.argv[i + 1];
}

function diffReport(): Report {
  const empty: Report = { errors: [], warnings: [], info: [] };
  if (process.argv.includes('--no-diff') || !git(['rev-parse', '--verify', 'HEAD'], true)) return empty;

  // The commit-msg hook (ADR 046, Q21): the staged change, judged strictly against its own message.
  const messageFile = arg('--message-file');
  if (messageFile) return checkDiff(lines(git(['diff', '--cached', '--name-only'])), readFileSync(messageFile, 'utf8'), true);

  if (process.env.CI) {
    const base = process.env.SPEC_CHECK_BASE || 'HEAD~1';
    if (/^0+$/.test(base) || !git(['rev-parse', '--verify', `${base}^{commit}`], true)) return empty;
    // Each commit against its own message (Q21); merges carry commits that were checked themselves.
    const commits = lines(git(['rev-list', '--reverse', '--no-merges', `${base}..HEAD`])).map((sha) => ({
      sha,
      changed: lines(git(['diff-tree', '--root', '--no-commit-id', '--name-only', '-r', sha])),
      message: git(['log', '-1', '--format=%B', sha]),
    }));
    return checkCommits(commits);
  }

  const changed = process.argv.includes('--staged')
    ? lines(git(['diff', '--cached', '--name-only']))
    : [...lines(git(['diff', '--name-only', 'HEAD'])), ...lines(git(['ls-files', '--others', '--exclude-standard']))];
  return checkDiff(changed, '', false);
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
const spec = checkSpec(load(['docs/spec/*.md']), load(TEST_GLOBS), status.phase, { strictCurrent });
const diff = diffReport();

const errors = [...spec.errors, ...diff.errors, ...phaseExitReview()];
for (const w of [...spec.warnings, ...diff.warnings]) console.warn(`warning: ${w}`);
for (const i of [...spec.info, ...diff.info]) console.log(`spec:check: ${i}`);
if (errors.length > 0) {
  for (const e of errors) console.error(`error: ${e}`);
  console.error(`spec:check failed with ${errors.length} error(s)`);
  process.exit(1);
}
