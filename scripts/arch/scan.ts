/**
 * Scans source text for ownership signatures (scripts/arch/signatures.ts) and reasoned exceptions.
 * Pure: the caller reads the files.
 */
import picomatch from 'picomatch';
import { codeOf } from '../lib/comments';
import { TEST_CODE } from '../lib/paths';
import { atIndent, brokenLines, pieceText } from './broken-lines';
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
  const raw = text.split('\n');
  const code = codeOf(file, text).split('\n'); // a name in a comment is no use of it; read as the file's language, lines kept
  for (const s of applicable) {
    const lines = s.readsComments ? raw : code;
    // `seen`: a line in a hit already, so a piece holding it is not counted again (the piece's limit: one hit per piece).
    // `excused`: a line whose own hit an exception excused, left out of the pieces holding it, so the exception covers
    // only what it sits above and a piece is judged on its other lines.
    const seen = new Array<boolean>(lines.length).fill(false);
    const excused = new Array<boolean>(lines.length).fill(false);
    const record = (i: number, isExcepted: boolean) => {
      (isExcepted ? result.exceptions : result.hits).push({ rule: `owner/${s.id}`, file, line: i + 1 });
    };
    lines.forEach((line, i) => {
      if (!s.pattern.test(line) || (s.context && !s.context(lines, i))) return;
      const isExcepted = excepted(raw, i, s.id);
      (isExcepted ? excused : seen)[i] = true;
      record(i, isExcepted);
    });
    // ADR 215: a piece the formatter broke over lines is read as one line too, at its first line's place and indent.
    // As any line, its exception sits on its first line or the line above (docs/architecture.md §7).
    for (const b of brokenLines(raw)) {
      // the pieces as written: a comment inside one doesn't split it
      if (seen.slice(b.start, b.end + 1).some(Boolean)) continue;
      const text = pieceText(
        lines,
        b.parts.filter((k) => !excused[k]),
      );
      if (!s.pattern.test(text)) continue;
      const joined = [...lines.slice(0, b.start), atIndent(lines, b, text), ...lines.slice(b.end + 1)];
      if (s.context && !s.context(joined, b.start)) continue;
      const isExcepted = excepted(raw, b.start, s.id);
      (isExcepted ? excused : seen).fill(true, b.start, b.end + 1);
      record(b.start, isExcepted);
    }
  }
  result.hits.sort((a, b) => a.line - b.line);
  result.exceptions.sort((a, b) => a.line - b.line);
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
