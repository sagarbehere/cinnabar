/**
 * The architecture part of `npm run test:report` (ADR 046): the ratchet baseline's total and how it
 * has moved, the reasoned exceptions by rule, and whether a periodic architecture review is due.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { git, gitLines } from '../lib/git';
import { describe, total, type Counts } from './baseline';
import { exceptionsOnly } from './collect';
import { lastReviewDate, reportNames, reviewReminder } from './periodic';

/** The baseline's total at each commit that changed it, oldest first. */
function history(repo: string): { date: string; total: number }[] {
  return gitLines(['log', '--reverse', '--format=%H %cs', '--', 'scripts/arch/baseline.json'], { cwd: repo }).map((line) => {
    const [sha, date] = line.split(' ') as [string, string];
    const text = git(['show', `${sha}:scripts/arch/baseline.json`], { cwd: repo });
    return { date, total: total(JSON.parse(text) as Counts) };
  });
}

export function architectureReport(repo: string, today: string): string[] {
  const baseline = JSON.parse(readFileSync(join(repo, 'scripts/arch/baseline.json'), 'utf8')) as Counts;
  const past = history(repo);
  const lines = ['Architecture (ADR 046)', `  ratchet baseline: ${describe(baseline)}`];
  if (past.length > 1) lines.push(`  trend (all units together): ${past.slice(-6).map((p) => `${p.date} ${p.total}`).join(' → ')}`);
  const byRule = new Map<string, number>();
  for (const e of exceptionsOnly(repo)) byRule.set(e.rule, (byRule.get(e.rule) ?? 0) + 1);
  lines.push(`  reasoned exceptions: ${byRule.size ? [...byRule].sort().map(([r, n]) => `${r} ${n}${n >= 3 ? ' (rule may be wrong)' : ''}`).join(', ') : 'none'}`);
  const reminder = reviewReminder(lastReviewDate(reportNames(repo)), today);
  lines.push(`  periodic review: ${reminder ?? `last on ${lastReviewDate(reportNames(repo))}, not due yet`}`);
  return lines;
}
