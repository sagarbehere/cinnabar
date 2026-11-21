import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { REPO_ROOT } from '../lib/paths';
import { budgetProblems, FILE_CAPS_KB, namedDocs, READING_SET_KB, referenceProblems, wholeDocs } from './budget';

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
    expect(budgetProblems((p) => (p === 'CLAUDE.md' ? null : 1), o)).toEqual([
      'CLAUDE.md is missing: it is in the reading set (ADR 134)',
    ]);
  });

  it('[ADR 134] a reference document the reading set doesn’t name is a problem: nothing would lead to it', () => {
    const texts: Record<string, string> = { 'CLAUDE.md': 'see `docs/owners.md`', 'docs/progress.md': '' };
    expect(referenceProblems((p) => texts[p] ?? '', { files: o.files, references: ['docs/owners.md'] })).toEqual([]);
    expect(
      referenceProblems((p) => texts[p] ?? '', { files: o.files, references: ['docs/owners.md', 'docs/runbooks.md'] }),
    ).toEqual(['docs/runbooks.md is named by no file of the reading set: say there when to open it (ADR 134)']);
  });

  it('[ADR 134] the reading set and the reference documents are read from CLAUDE.md’s paragraph, its real text (R-258); the budget is ADR 134’s', () => {
    const named = namedDocs(readFileSync(join(REPO_ROOT, 'CLAUDE.md'), 'utf8'));
    expect(named).toEqual({
      files: ['CLAUDE.md', 'docs/progress.md', 'docs/architecture.md', 'docs/lessons.md', 'docs/process.md'],
      references: ['docs/owners.md', 'docs/runbooks.md'],
    });
    expect(wholeDocs(named)).not.toContain('docs/architecture.md'); // checked first, whole, by `checkedText`
    expect([READING_SET_KB, FILE_CAPS_KB]).toEqual([44, { 'docs/progress.md': 6 }]);
  });

  it('[ADR 134] a reading set CLAUDE.md doesn’t name in its paragraph is an error, not an empty set; a document named after “Known work” is in neither', () => {
    expect(() => namedDocs('Read `docs/progress.md` first.')).toThrow(/Read at the start of every session/);
    expect(
      namedDocs(
        '**Read at the start of every session**: this file, `docs/a.md`. How: `docs/b.md`. Reference, when needed: `docs/c.md`. Known work: `docs/d.md`.',
      ),
    ).toEqual({ files: ['CLAUDE.md', 'docs/a.md', 'docs/b.md'], references: ['docs/c.md'] });
  });
});
