/**
 * The commit review gate (ADR 046, decision 4; docs/reviews/commit-review.md). Pure rules: what a
 * reviewer's result must look like, and whether a commit may go ahead. scripts/review/record.ts and
 * scripts/review/check.ts do the I/O.
 */
import { isDocs } from '../lib/paths';

const SEVERITIES = ['blocker', 'should-fix', 'note'] as const;
const KINDS = ['owner', 'layer', 'one-way', 'write', 'special-case', 'class', 'test', 'spec', 'leftover', 'exception', 'guidance'] as const;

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
  verdict: 'clean' | 'findings';
  summary: string;
  findings: Finding[];
}

/** Problems with a reviewer's result file; empty when it is valid. */
export function resultProblems(value: unknown): string[] {
  const r = value as Partial<ReviewResult> | null;
  if (!r || typeof r !== 'object') return ['the result is not a JSON object'];
  const problems: string[] = [];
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
  if (r.verdict === 'clean' && blocking) problems.push('verdict is "clean" but there are blocker or should-fix findings');
  return problems;
}

/** `review-deferred: F2 — reason` lines of a commit message: finding id → reason. */
export function deferrals(message: string): Map<string, string> {
  const out = new Map<string, string>();
  for (const m of message.matchAll(/^review-deferred:\s*([\w-]+)\s*(?:—|-{1,2}|:)\s*(\S.*)$/gm)) out.set(m[1] as string, (m[2] as string).trim());
  return out;
}

export interface Gate {
  staged: string[];
  message: string;
  /** The review recorded for exactly this staged diff, if any. */
  review: ReviewResult | null;
  merging: boolean;
}

/** Why the commit may not go ahead; empty when it may. */
export function gateProblems(g: Gate): string[] {
  if (g.merging || g.staged.length === 0 || g.staged.every(isDocs)) return [];
  if (!g.review) {
    return ['this change has no review for its exact staged diff. Run the reviewer (docs/reviews/commit-review.md), then `npm run -s review:record -- <result.json>`.'];
  }
  const deferred = deferrals(g.message);
  const problems: string[] = [];
  for (const f of g.review.findings) {
    if (f.severity === 'blocker') problems.push(`${f.id} is a blocker (${f.file}:${f.line}): fix it, or ask the owner.`);
    else if (f.severity === 'should-fix' && !deferred.has(f.id)) {
      problems.push(`${f.id} (${f.file}:${f.line}) is neither fixed nor deferred: fix it and review again, or add \`review-deferred: ${f.id} — <reason>\`.`);
    }
  }
  return problems;
}
