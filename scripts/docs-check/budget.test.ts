import { describe, expect, it } from 'vitest';
import { budgetProblems, FILE_CAPS_KB, READING_SET, READING_SET_KB, REFERENCE_DOCS, referenceProblems } from './budget';

describe('docs:check: the reading set’s size budget (ADR 134)', () => {
  const o = { files: ['CLAUDE.md', 'docs/progress.md'], totalKb: 10, capsKb: { 'docs/progress.md': 6 } };

  it('[ADR 134] holds the reading set to one total, not a budget per file: one file may grow while the whole stays within it', () => {
    expect(budgetProblems((p) => (p === 'CLAUDE.md' ? 7 * 1024 : 3 * 1024), o)).toEqual([]);
    expect(budgetProblems((p) => (p === 'CLAUDE.md' ? 7 * 1024 : 3 * 1024 + 1), o)).toEqual([
      'the reading set is 10.0 KB, over its budget of 10 KB (ADR 134): move what is looked up rather than read every session to a reference document, or a rule that a check could hold to a check',
    ]);
  });

  it('[ADR 134] keeps the handoff to its own cap inside the total', () => {
    expect(budgetProblems((p) => (p === 'docs/progress.md' ? 6 * 1024 + 512 : 1), { ...o, totalKb: 100 })).toEqual([
      'docs/progress.md is 6.5 KB, over its cap of 6 KB (ADR 134): rewrite it, and move history to docs/archive/',
    ]);
  });

  it('a missing file is a problem', () => {
    expect(budgetProblems((p) => (p === 'CLAUDE.md' ? null : 1), o)).toEqual(['CLAUDE.md is missing: it is in the reading set (ADR 134)']);
  });

  it('[ADR 134] a reference document the reading set doesn’t name is a problem: nothing would lead to it', () => {
    const texts: Record<string, string> = { 'CLAUDE.md': 'see `docs/owners.md`', 'docs/progress.md': '' };
    expect(referenceProblems((p) => texts[p] ?? '', { files: o.files, references: ['docs/owners.md'] })).toEqual([]);
    expect(referenceProblems((p) => texts[p] ?? '', { files: o.files, references: ['docs/owners.md', 'docs/runbooks.md'] })).toEqual([
      'docs/runbooks.md is named by no file of the reading set: say there when to open it (ADR 134)',
    ]);
  });

  it('the reading set, its budget and the reference documents are ADR 134’s', () => {
    expect(READING_SET).toEqual(['CLAUDE.md', 'docs/progress.md', 'docs/architecture.md', 'docs/lessons.md', 'docs/process.md']);
    expect([READING_SET_KB, FILE_CAPS_KB]).toEqual([44, { 'docs/progress.md': 6 }]);
    expect(REFERENCE_DOCS).toEqual(['docs/owners.md', 'docs/runbooks.md']);
  });
});
