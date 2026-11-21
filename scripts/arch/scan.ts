/**
 * Scans source text for ownership signatures (scripts/arch/signatures.ts) and reasoned exceptions.
 * Pure: the caller reads the files.
 */
import picomatch from 'picomatch';
import { TEST_CODE } from '../lib/paths';
import { CHECKER, EXCLUDED, type Signature } from './signatures';

export interface Hit {
  rule: string;
  file: string;
  line: number;
}

const EXCEPTION = /arch-exception\(([\w-]+)\)\s*:\s*\S/;

/** The signatures that apply to a file: in scope, not excluded, and the file isn't their owner; test code (ADR 123) only for `includeTests`. */
export function signaturesFor(file: string, signatures: Signature[]): Signature[] {
  if (picomatch.isMatch(file, EXCLUDED, { dot: true })) return [];
  const testCode = picomatch.isMatch(file, TEST_CODE);
  return signatures.filter(
    (s) => (s.includeTests || !testCode) && picomatch.isMatch(file, s.scope) && !picomatch.isMatch(file, s.allowed),
  );
}

/** An exception for `id` on this line or the line above. */
function excepted(lines: string[], i: number, id: string): boolean {
  return [lines[i], lines[i - 1]].some((l) => {
    const m = l === undefined ? null : EXCEPTION.exec(l);
    return m !== null && m[1] === id;
  });
}

export interface ScanResult {
  hits: Hit[];
  /** Lines where a reasoned exception suppressed a hit. */
  exceptions: Hit[];
}

export function scanFile(file: string, text: string, signatures: Signature[]): ScanResult {
  const applicable = signaturesFor(file, signatures);
  const result: ScanResult = { hits: [], exceptions: [] };
  if (applicable.length === 0) return result;
  const lines = text.split('\n');
  lines.forEach((line, i) => {
    for (const s of applicable) {
      if (!s.pattern.test(line) || (s.context && !s.context(lines, i))) continue;
      const hit = { rule: `owner/${s.id}`, file, line: i + 1 };
      (excepted(lines, i, s.id) ? result.exceptions : result.hits).push(hit);
    }
  });
  return result;
}

/**
 * Reasoned exceptions written with each tool's own comment (docs/architecture.md §7), by the rule they
 * set aside: `eslint-disable… <rules> -- why`, `stylelint-disable… <rules> -- why`, a file's own setting of a rule
 * (`/* eslint <rule>: <options> -- why *\/`, R-495 review F1), `jscpd:ignore-start -- why`. (Exceptions to ownership signatures are found by scanFile.)
 */
export function suppressions(file: string, text: string): Hit[] {
  const out: Hit[] = [];
  if (picomatch.isMatch(file, CHECKER)) return out; // the checker's own code and tests spell these patterns out
  text.split('\n').forEach((line, i) => {
    const lint = /\b(eslint|stylelint)-disable(?:-next-line|-line)?(?:\s+([^*]*?))?\s+--\s+\S/.exec(line);
    const rules = lint ? (lint[2] ?? '').split(/[\s,]+/).filter(Boolean) : [];
    if (lint)
      for (const rule of rules.length ? rules : ['(every rule)'])
        out.push({ rule: `${lint[1]}/${rule}`, file, line: i + 1 });
    const setting = /\/\*\s*eslint\s+([\w@/-]+)\s*:[^\n]*?\s--\s+\S/.exec(line);
    if (setting) out.push({ rule: `eslint/${setting[1]}`, file, line: i + 1 });
    if (/jscpd:ignore-start\s+--\s+\S/.test(line)) out.push({ rule: 'dup/jscpd', file, line: i + 1 });
  });
  return out;
}

/** [ADR 046, decision 8] This many reasoned exceptions to one rule mean the rule may be wrong: propose changing it. */
const RULE_MAY_BE_WRONG = 3;

/** Reasoned exceptions counted by rule, sorted by rule (R-90: one tally for `arch:check` and the test report). */
export function exceptionsByRule(hits: readonly Hit[]): { rule: string; count: number; mayBeWrong: boolean }[] {
  const byRule = new Map<string, number>();
  for (const h of hits) byRule.set(h.rule, (byRule.get(h.rule) ?? 0) + 1);
  return [...byRule]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([rule, count]) => ({ rule, count, mayBeWrong: count >= RULE_MAY_BE_WRONG }));
}
