/**
 * What the baseline on disk may hold, compared with the committed one (ADR 046). Pure functions;
 * scripts/arch/check.ts reads the files.
 *
 * - No count, per rule and file, may rise above the committed one, whatever route changed the file:
 *   an allowance can't be shifted to another file, and code moved into a new file meets every rule.
 * - During a merge, the reference is the larger of the two parents' counts.
 * - A rule's total may rise only with a raise recorded in scripts/arch/raises.json that cites an ADR
 *   the owner accepted and that names the rule (ADR 046: raising needs such an ADR).
 */
import { increases, type Counts } from './baseline';

export interface Raise {
  rule: string;
  adr: string;
  date: string;
}

/** Rule by rule and file by file, the larger count of two baselines (the parents of a merge). */
export function maxCounts(a: Counts, b: Counts | null): Counts {
  const out: Counts = JSON.parse(JSON.stringify(a)) as Counts;
  for (const [rule, byFile] of Object.entries(b ?? {})) {
    for (const [file, n] of Object.entries(byFile)) {
      const into = (out[rule] ??= {});
      into[file] = Math.max(into[file] ?? 0, n);
    }
  }
  return out;
}

/** Counts on disk above the committed ones (per rule and file) that no new, ADR-backed raise covers. */
export function unjustifiedRaises(onDisk: Counts, committed: Counts, newRaises: Raise[]): string[] {
  const raised = new Set(newRaises.map((r) => r.rule));
  return increases(committed, onDisk)
    .filter((i) => !raised.has(i.rule))
    .map((i) => `${i.rule} in ${i.file}: ${i.current} in scripts/arch/baseline.json, ${i.baseline} committed`);
}

/** Problems with a raise: the ADR must exist, be accepted, and name the rule. */
export function raiseProblems(raise: Raise, adrText: string | null): string[] {
  if (adrText === null) return [`ADR ${raise.adr} doesn't exist`];
  const problems: string[] = [];
  // both forms the ADRs use: `- Status: accepted …` and `- Status: **accepted …**`
  if (!/^- Status: (?:\*\*)?accepted/m.test(adrText)) problems.push(`ADR ${raise.adr} isn't accepted`);
  const named = new RegExp(`(^|[\\s\`'"(])${raise.rule.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}($|[\\s\`'"),.;:])`, 'm');
  if (!named.test(adrText)) problems.push(`ADR ${raise.adr} doesn't name ${raise.rule}`);
  return problems;
}

/** The raises on disk that the committed raises don't hold: the ones this change makes, each to be checked against its ADR. */
export function freshRaises(committed: readonly Raise[], onDisk: readonly Raise[]): Raise[] {
  const before = new Set(committed.map((r) => JSON.stringify(r)));
  return onDisk.filter((r) => !before.has(JSON.stringify(r)));
}
