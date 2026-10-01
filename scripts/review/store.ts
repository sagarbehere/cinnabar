/**
 * Where review results are kept: one file per staged diff, named by the diff's hash, inside the git
 * directory (never committed). A change made after the review has another hash, so it needs a new review.
 */
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { git, gitLines } from '../lib/git';
import type { ReviewResult } from './lib';

/** The hash of exactly what is staged. */
export function stagedHash(repo: string): string {
  const diff = git(['diff', '--cached', '--binary', '--no-color', '--no-ext-diff', '--full-index'], { cwd: repo, raw: true });
  return createHash('sha256').update(diff).digest('hex');
}

export function stagedPaths(repo: string): string[] {
  return gitLines(['diff', '--cached', '--name-only'], { cwd: repo });
}

export function merging(repo: string): boolean {
  return git(['rev-parse', '-q', '--verify', 'MERGE_HEAD'], { cwd: repo, allowFail: true }) !== null;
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
