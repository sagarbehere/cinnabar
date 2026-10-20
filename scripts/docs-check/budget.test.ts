import { describe, expect, it } from 'vitest';
import { budgetProblems, DOC_BUDGETS_KB } from './budget';

describe('docs:check: the reading set’s size budget (ADR 134)', () => {
  const budgets = { 'CLAUDE.md': 8, 'docs/progress.md': 6 };

  it('passes a file at its budget, and names one over it with its size, its budget and the ADR', () => {
    expect(budgetProblems((p) => (p === 'CLAUDE.md' ? 8 * 1024 : 100), budgets)).toEqual([]);
    expect(budgetProblems((p) => (p === 'CLAUDE.md' ? 8 * 1024 + 1 : 6 * 1024 + 512), budgets)).toEqual([
      'CLAUDE.md is 8.0 KB, over its budget of 8 KB (ADR 134): split it or move history to docs/archive/',
      'docs/progress.md is 6.5 KB, over its budget of 6 KB (ADR 134): split it or move history to docs/archive/',
    ]);
  });

  it('a missing file is a problem', () => {
    expect(budgetProblems((p) => (p === 'CLAUDE.md' ? null : 1), budgets)).toEqual(['CLAUDE.md is missing: it is in the reading set (ADR 134)']);
  });

  it('the budgets are ADR 134’s', () => {
    expect(DOC_BUDGETS_KB).toEqual({ 'CLAUDE.md': 8, 'docs/architecture.md': 29, 'docs/lessons.md': 8, 'docs/progress.md': 6, 'docs/process.md': 14 });
  });
});
