/**
 * The architecture part of `npm run test:report` (ADR 046): the ratchet baseline's total and how it
 * has moved, the reasoned exceptions by rule, and how close the next scoped review is (ADR 170).
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { git, gitLines } from '../lib/git';
import { daysBefore, median, REPORT_DAYS } from '../lib/stats';
import { describe, total, type Counts } from './baseline';
import { exceptionsOnly } from './collect';
import { exceptionsByRule } from './scan';
import { readReviewLog } from '../review/store';
import { scopedReview } from './periodic';

/** The baseline's total at each commit that changed it, oldest first. */
function history(repo: string): { date: string; total: number }[] {
  return gitLines(['log', '--reverse', '--format=%H %cs', '--', 'scripts/arch/baseline.json'], { cwd: repo }).map(
    (line) => {
      const [sha, date] = line.split(' ') as [string, string];
      const text = git(['show', `${sha}:scripts/arch/baseline.json`], { cwd: repo });
      return { date, total: total(JSON.parse(text) as Counts) };
    },
  );
}

/** ADR 047: what the reviews before a push cost and find, over the report window. */
function reviewLines(today: string): string[] {
  const since = daysBefore(new Date(Date.parse(today)));
  const recent = readReviewLog().filter((r) => r.at >= since);
  if (!recent.length) return ['  reviews before push: none recorded yet'];
  const pushes = new Set(recent.map((r) => r.base)).size;
  return [
    `  reviews before push (${REPORT_DAYS} days): ${recent.length} passes for ${pushes} units of work; median ${median(recent.map((r) => r.lines))} lines reviewed, ${median(recent.map((r) => r.blocking))} findings to fix per pass`,
  ];
}

export function architectureReport(repo: string, today: string): string[] {
  const baseline = JSON.parse(readFileSync(join(repo, 'scripts/arch/baseline.json'), 'utf8')) as Counts;
  const past = history(repo);
  const lines = ['Architecture (ADR 046)', `  ratchet baseline: ${describe(baseline)}`];
  if (past.length > 1)
    lines.push(
      `  trend (all units together): ${past
        .slice(-6)
        .map((p) => `${p.date} ${p.total}`)
        .join(' → ')}`,
    );
  const byRule = exceptionsByRule(exceptionsOnly(repo));
  lines.push(
    `  reasoned exceptions: ${byRule.length ? byRule.map((e) => `${e.rule} ${e.count}${e.mayBeWrong ? ' (rule may be wrong)' : ''}`).join(', ') : 'none'}`,
  );
  lines.push(...reviewLines(today));
  lines.push(`  scoped review: ${scopedReview(repo).line}`);
  return lines;
}
