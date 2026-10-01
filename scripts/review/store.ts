/**
 * Where review results are kept (ADR 047): one file per reviewed diff, named by the diff's hash, inside
 * the git directory (never committed). The diff is everything not yet on the remote: its commit to
 * HEAD. A change made after the review gives another hash, so it needs a new review. Each recorded
 * review is also logged, for `npm run test:report`.
 */
import { createHash } from 'node:crypto';
import { appendFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { git, gitLines } from '../lib/git';
import { impactDir } from '../test-impact/paths';
import type { ReviewResult } from './lib';

const EMPTY_TREE = '4b825dc642cb6eb9a060e54bf8d69288fbee4904';

/**
 * Where the unpushed work starts: the upstream branch, else origin/main, else (no remote yet) the
 * empty tree. During a push the hook gets the remote's commit itself.
 */
export function pushBase(repo: string): string {
  const upstream = git(['rev-parse', '--verify', '-q', '@{u}'], { cwd: repo, allowFail: true });
  if (upstream) return git(['merge-base', upstream, 'HEAD'], { cwd: repo });
  const main = git(['rev-parse', '--verify', '-q', 'origin/main'], { cwd: repo, allowFail: true });
  return main ? git(['merge-base', main, 'HEAD'], { cwd: repo }) : EMPTY_TREE;
}

export interface Range {
  base: string;
  head: string;
}

export function rangeHash(repo: string, r: Range): string {
  const diff = git(['diff', '--binary', '--no-color', '--no-ext-diff', '--full-index', r.base, r.head], { cwd: repo, raw: true });
  return createHash('sha256').update(diff).digest('hex');
}

export const rangePaths = (repo: string, r: Range): string[] => gitLines(['diff', '--name-only', r.base, r.head], { cwd: repo });

/** The commit messages in the range (empty for the empty tree's "range": then there is no history yet). */
export function rangeMessages(repo: string, r: Range): string {
  const range = r.base === EMPTY_TREE ? r.head : `${r.base}..${r.head}`;
  return git(['log', '--format=%B', range], { cwd: repo });
}

/** Lines changed in the range, for the review log. */
export function rangeSize(repo: string, r: Range): number {
  const stat = git(['diff', '--shortstat', r.base, r.head], { cwd: repo });
  return [...stat.matchAll(/(\d+) (?:insertion|deletion)/g)].reduce((n, m) => n + Number(m[1]), 0);
}

function dir(repo: string): string {
  const d = join(repo, git(['rev-parse', '--git-path', 'cinnabar/reviews'], { cwd: repo }));
  mkdirSync(d, { recursive: true });
  return d;
}

export function saveReview(repo: string, hash: string, result: ReviewResult): string {
  const file = join(dir(repo), `${hash}.json`);
  writeFileSync(file, `${JSON.stringify({ at: new Date().toISOString(), ...result }, null, 2)}\n`);
  return file;
}

export function loadReview(repo: string, hash: string): ReviewResult | null {
  const file = join(dir(repo), `${hash}.json`);
  return existsSync(file) ? (JSON.parse(readFileSync(file, 'utf8')) as ReviewResult) : null;
}

export interface ReviewLogEntry {
  at: string;
  base: string;
  head: string;
  lines: number;
  verdict: ReviewResult['verdict'];
  findings: number;
  blocking: number;
}

const reviewLog = (): string => join(impactDir(), 'reviews.jsonl');

export function logReview(entry: ReviewLogEntry): void {
  mkdirSync(dirname(reviewLog()), { recursive: true });
  appendFileSync(reviewLog(), `${JSON.stringify(entry)}\n`);
}

export function readReviewLog(): ReviewLogEntry[] {
  if (!existsSync(reviewLog())) return [];
  return readFileSync(reviewLog(), 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l) as ReviewLogEntry);
}
