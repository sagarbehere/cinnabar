/**
 * The review gate (ADR 046 decision 4, ADR 047; docs/reviews/commit-review.md). Pure rules: what a
 * reviewer's result must look like, and whether a push may go ahead. scripts/review/record.ts and
 * scripts/review/check.ts do the I/O.
 */
import { isCode } from '../lib/paths';

const SEVERITIES = ['blocker', 'should-fix', 'note'] as const;
/** One kind per item of the reviewer's checklist (docs/reviews/commit-review.md), in its order. */
export const KINDS = [
  'owner',
  'layer',
  'one-way',
  'write',
  'special-case',
  'class',
  'test',
  'spec',
  'leftover',
  'guard',
  'exception',
  'guidance',
  'per-row',
] as const;

export interface Finding {
  id: string;
  kind: (typeof KINDS)[number];
  severity: (typeof SEVERITIES)[number];
  file: string;
  line: number;
  finding: string;
  fix: string;
}

export interface ReviewResult {
  /** The commit the reviewer read (`git rev-parse HEAD` when it started, ADR 070). */
  head: string;
  verdict: 'clean' | 'findings';
  summary: string;
  findings: Finding[];
}

/** Problems with a reviewer's result file; empty when it is valid. */
export function resultProblems(value: unknown): string[] {
  const r = value as Partial<ReviewResult> | null;
  if (!r || typeof r !== 'object') return ['the result is not a JSON object'];
  const problems: string[] = [];
  if (typeof r.head !== 'string' || !/^[0-9a-f]{40}$/.test(r.head))
    problems.push('head must be the full commit id the reviewer read (`git rev-parse HEAD`)');
  if (r.verdict !== 'clean' && r.verdict !== 'findings') problems.push('verdict must be "clean" or "findings"');
  if (typeof r.summary !== 'string' || !r.summary.trim()) problems.push('summary is missing');
  if (!Array.isArray(r.findings)) return [...problems, 'findings must be a list'];
  r.findings.forEach((f, i) => {
    const at = `findings[${i}]`;
    if (!f || typeof f.id !== 'string' || !f.id) problems.push(`${at}: id is missing`);
    if (!SEVERITIES.includes(f?.severity)) problems.push(`${at}: severity must be one of ${SEVERITIES.join(', ')}`);
    if (!KINDS.includes(f?.kind)) problems.push(`${at}: kind must be one of ${KINDS.join(', ')}`);
    if (typeof f?.finding !== 'string' || !f.finding.trim()) problems.push(`${at}: finding is missing`);
  });
  const blocking = r.findings.some((f) => f?.severity !== 'note');
  if (r.verdict === 'clean' && blocking)
    problems.push('verdict is "clean" but there are blocker or should-fix findings');
  return problems;
}

/** Why a result can't be recorded for `head`, or nothing: a malformed result, or one that read another commit (ADR 070). */
export function recordProblems(result: unknown, head: string): string[] {
  const problems = resultProblems(result);
  if (problems.length) return problems;
  const wrong = headProblem((result as ReviewResult).head, head);
  return wrong ? [wrong] : [];
}

/** [ADR 070] Why a result can't be recorded for `head`: it reviewed another commit. */
export const headProblem = (reviewed: string, head: string): string | null =>
  reviewed === head
    ? null
    : `the reviewer read ${reviewed.slice(0, 7)}, but HEAD is ${head.slice(0, 7)}: commit first, check \`git log\`, then review again.`;

/** `review-deferred: F2 — reason` lines of a commit message: finding id → reason. */
export function deferrals(message: string): Map<string, string> {
  const out = new Map<string, string>();
  for (const m of message.matchAll(/^review-deferred:\s*([\w-]+)\s*(?:—|-{1,2}|:)\s*(\S.*)$/gm))
    out.set(m[1] as string, (m[2] as string).trim());
  return out;
}

export interface Gate {
  /** Paths the pushed range changes. */
  paths: string[];
  /** The commit messages in the pushed range (where deferrals are written). */
  messages: string;
  /** The review that covers this range, if any (`coveringHeads`), and the messages of the commits after the one it read. */
  review: ReviewResult | null;
  /** Messages of the commits after the reviewed one, none of which changes product code: where `review-fixed:` lines count. */
  laterMessages?: string;
  /** `docs/backlog.md` at the range's head: where a deferred finding goes (ADR 134 decision 5). */
  backlog: string;
}

/** Why a deferral's reason doesn't hold: it names no backlog entry that exists, and isn't a disagreement (ADR 134 decision 5). */
export function deferralProblem(reason: string, backlog: string): string | null {
  if (/^not a problem\b/i.test(reason)) return null;
  const named = [...reason.matchAll(/\bB-(\d+)\b/g)].map((m) => `B-${m[1]}`);
  if (!named.length)
    return "names no docs/backlog.md entry (`B-nn: <reason>`), and isn't a disagreement (`not a problem because …`)";
  const missing = named.filter((b) => !backlog.includes(`**${b}**`));
  return missing.length ? `names ${missing.join(', ')}, which docs/backlog.md doesn't have` : null;
}

/**
 * The heads a recorded review may be for, newest first: the pushed head, then each commit before it while every
 * commit after that one changes no product code (`isCode`; the owner, 2026-10-18). `commits`: the range's, newest
 * first, with the paths each changes. A fix to a review's finding in docs then needs no new pass. A range of no
 * commits (the head already pushed elsewhere) is covered by a review of its head.
 */
export function coveringHeads(commits: readonly { sha: string; paths: readonly string[] }[], head: string): string[] {
  if (!commits.length) return [head];
  const heads: string[] = [];
  for (const c of commits) {
    heads.push(c.sha);
    if (c.paths.some(isCode)) break;
  }
  return heads;
}

/** `review-fixed: F1` lines: findings a later commit that changes no product code fixed (a docs fix). */
export const laterFixes = (messages: string): Set<string> =>
  new Set([...messages.matchAll(/^review-fixed:\s*([\w-]+)\b/gm)].map((m) => m[1] as string));

/** Why the push may not go ahead; empty when it may. Only product code needs a review (ADR 047). */
export function gateProblems(g: Gate): string[] {
  if (!g.paths.some(isCode)) return [];
  if (!g.review) {
    return [
      'this push changes product code and has no review of its exact diff. Run the reviewer (docs/reviews/commit-review.md), then `npm run -s review:record -- <result.json>`.',
    ];
  }
  const deferred = deferrals(g.messages);
  const fixed = laterFixes(g.laterMessages ?? '');
  const problems: string[] = [];
  for (const f of g.review.findings) {
    if (fixed.has(f.id) && f.severity !== 'blocker') continue;
    if (f.severity === 'blocker')
      problems.push(`${f.id} is a blocker (${f.file}:${f.line}): fix it, or ask the owner.`);
    else if (f.severity === 'should-fix') {
      const reason = deferred.get(f.id);
      const wrong = reason === undefined ? null : deferralProblem(reason, g.backlog);
      if (reason === undefined)
        problems.push(
          `${f.id} (${f.file}:${f.line}) is neither fixed nor deferred: fix it and review again, or add it to docs/backlog.md and commit a line \`review-deferred: ${f.id} — B-nn: <reason>\` (an empty commit is fine).`,
        );
      else if (wrong) problems.push(`${f.id}'s deferral ${wrong}.`);
    }
  }
  return problems;
}

const ZERO = /^0+$/;

/**
 * The ranges a push sends, from the lines git gives the pre-push hook (`<local ref> <local sha>
 * <remote ref> <remote sha>`): from what the remote has (for a new branch, `newBranchBase`) to the
 * local commit. A deleted ref sends nothing.
 */
export function pushedRanges(stdin: string, newBranchBase: () => string): { base: string; head: string }[] {
  return stdin
    .split('\n')
    .map((line) => line.trim().split(/\s+/))
    .filter((f) => f.length === 4 && !ZERO.test(f[1] as string))
    .map(([, local, , remote]) => ({
      base: ZERO.test(remote as string) ? newBranchBase() : (remote as string),
      head: local as string,
    }));
}

/**
 * [ADR 047] A push's base is where the local work left the remote's commit (`git merge-base`), the same base
 * review:record uses; when git finds none, the remote has commits this machine lacks, and this says what to do.
 */
export const remoteAheadProblem = (remote: string): string =>
  `the remote has commits this machine doesn't (${remote.slice(0, 7)}): git pull first, then review what is left to push.`;
