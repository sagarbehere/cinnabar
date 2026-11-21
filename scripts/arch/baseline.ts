/**
 * The ratchet (ADR 046): violation counts per rule and per file may only go down.
 * Pure functions over count tables; scripts/arch/check.ts reads and writes the files.
 */

/** rule → file → count. A count is the number of violations, or for a size rule how far over the limit. */
export type Counts = Record<string, Record<string, number>>;

export interface Increase {
  rule: string;
  file: string;
  baseline: number;
  current: number;
}

export function add(counts: Counts, rule: string, file: string, n = 1): void {
  if (n <= 0) return;
  const byFile = (counts[rule] ??= {});
  byFile[file] = (byFile[file] ?? 0) + n;
}

/** Every rule and file whose count is above the baseline (a missing entry counts as 0). */
export function increases(baseline: Counts, current: Counts): Increase[] {
  const out: Increase[] = [];
  for (const [rule, byFile] of Object.entries(current)) {
    for (const [file, n] of Object.entries(byFile)) {
      const allowed = baseline[rule]?.[file] ?? 0;
      if (n > allowed) out.push({ rule, file, baseline: allowed, current: n });
    }
  }
  return out.sort((a, b) => a.rule.localeCompare(b.rule) || a.file.localeCompare(b.file));
}

/** The baseline lowered to the current counts. It never rises, and entries that reach 0 go. */
export function ratchet(baseline: Counts, current: Counts): Counts {
  const out: Counts = {};
  for (const rule of Object.keys(baseline).sort()) {
    for (const file of Object.keys(baseline[rule] ?? {}).sort()) {
      add(out, rule, file, Math.min(baseline[rule]?.[file] ?? 0, current[rule]?.[file] ?? 0));
    }
  }
  return out;
}

/** Counts sorted by rule and file, for a stable file on disk. */
export function sorted(counts: Counts): Counts {
  const out: Counts = {};
  for (const rule of Object.keys(counts).sort()) {
    for (const file of Object.keys(counts[rule] ?? {}).sort()) add(out, rule, file, counts[rule]?.[file]);
  }
  return out;
}

/** Rules counted by how far over the limit they are, not by how many times they fire. */
const SIZE_RULES = new Set([
  'eslint/max-lines',
  'eslint/max-lines-per-function',
  'eslint/complexity',
  'eslint/max-params',
  'eslint/max-depth',
]);

/** The baseline in its three units: violations, how far over the size limits, and duplicated lines. */
export function summary(counts: Counts): { violations: number; overLimits: number; duplicatedLines: number } {
  const of = (keep: (rule: string) => boolean) =>
    total(Object.fromEntries(Object.entries(counts).filter(([rule]) => keep(rule))));
  return {
    violations: of((r) => !SIZE_RULES.has(r) && r !== 'dup/jscpd'),
    overLimits: of((r) => SIZE_RULES.has(r)),
    duplicatedLines: of((r) => r === 'dup/jscpd'),
  };
}

export function describe(counts: Counts): string {
  const s = summary(counts);
  return `${s.violations} violations, ${s.overLimits} lines or points over the size limits, ${s.duplicatedLines} duplicated lines`;
}

export function total(counts: Counts): number {
  return Object.values(counts).reduce((sum, byFile) => sum + Object.values(byFile).reduce((a, b) => a + b, 0), 0);
}

/** How far over its limit a size rule's message says it is ("… (88). Maximum allowed is 60." → 28); 1 otherwise. */
export function overBy(message: string): number {
  const max = /Maximum allowed is (\d+)/.exec(message);
  const actual = /\((\d+)\)|complexity of (\d+)/.exec(message);
  if (!max || !actual) return 1;
  return Math.max(1, Number(actual[1] ?? actual[2]) - Number(max[1]));
}

/** ADR 122: a rule a run left out keeps the baseline's counts, so it neither reads as fixed nor lowers the baseline. */
export function keepRules(current: Counts, baseline: Counts, rules: readonly string[]): Counts {
  const out: Counts = { ...current };
  for (const rule of rules) {
    if (baseline[rule]) out[rule] = { ...baseline[rule] };
    else delete out[rule];
  }
  return out;
}

/** Where the baseline and its raises are kept. */
export const BASELINE_FILE = 'scripts/arch/baseline.json';
export const RAISES_FILE = 'scripts/arch/raises.json';

/** A baseline's text read as counts; one with merge-conflict markers throws, saying how to resolve it (`where` names it). */
export function parseBaseline(text: string, where: string): Counts {
  if (text.includes('<<<<<<<')) {
    throw new Error(
      `arch:check: ${where} has merge-conflict markers. Take the side that recorded a raise in ${RAISES_FILE} if either did (otherwise either side: \`git checkout --ours ${BASELINE_FILE}\`), then run \`npm run arch:ratchet\`. If both sides raised, re-run the other side's --raise. See docs/architecture.md §6.`,
    );
  }
  return JSON.parse(text) as Counts;
}

/** Whether today's counts leave slack in the baseline: a count fell, so the baseline must be lowered in the same commit. */
export const belowBaseline = (baseline: Counts, current: Counts): boolean =>
  JSON.stringify(sorted(ratchet(baseline, current))) !== JSON.stringify(sorted(baseline));
