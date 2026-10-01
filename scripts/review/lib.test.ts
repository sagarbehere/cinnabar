import { describe, expect, it } from 'vitest';
import { deferrals, gateProblems, resultProblems, type Finding, type ReviewResult } from './lib';

const finding = (id: string, severity: Finding['severity']): Finding => ({ id, kind: 'owner', severity, file: 'a.ts', line: 1, finding: 'x', fix: 'y' });
const review = (findings: Finding[]): ReviewResult => ({ verdict: findings.some((f) => f.severity !== 'note') ? 'findings' : 'clean', summary: 's', findings });
const gate = (o: Partial<Parameters<typeof gateProblems>[0]>) => gateProblems({ staged: ['packages/core/src/a.ts'], message: 'feat: x', review: null, merging: false, ...o });

describe('the commit review gate (ADR 046)', () => {
  it('needs a review recorded for the staged diff when code changes', () => {
    expect(gate({})[0]).toMatch(/no review for its exact staged diff/);
    expect(gate({ review: review([]) })).toEqual([]);
  });

  it('lets docs-only commits, empty commits and merges through without a review', () => {
    expect(gate({ staged: ['docs/adr/046.md', 'docs/progress.md'] })).toEqual([]);
    expect(gate({ staged: [] })).toEqual([]);
    expect(gate({ merging: true })).toEqual([]);
    expect(gate({ staged: ['docs/x.md', 'scripts/a.ts'] })[0]).toMatch(/no review/);
  });

  it('refuses a blocker; a should-fix must be fixed or deferred with a reason; notes pass', () => {
    expect(gate({ review: review([finding('F1', 'blocker')]) })[0]).toMatch(/F1 is a blocker/);
    expect(gate({ review: review([finding('F2', 'should-fix')]) })[0]).toMatch(/F2 .* neither fixed nor deferred/);
    expect(gate({ review: review([finding('F2', 'should-fix')]), message: 'feat: x\n\nreview-deferred: F2 — covered by R-15' })).toEqual([]);
    expect(gate({ review: review([finding('F3', 'note')]) })).toEqual([]);
  });

  it('reads deferrals with an em dash, a hyphen or a colon, and needs a reason', () => {
    const d = deferrals('x\n\nreview-deferred: F1 — a reason\nreview-deferred: F2 - another\nreview-deferred: F3: third\nreview-deferred: F4 —');
    expect([...d.keys()]).toEqual(['F1', 'F2', 'F3']);
  });

  it("checks the reviewer's result file", () => {
    expect(resultProblems(review([finding('F1', 'should-fix')]))).toEqual([]);
    expect(resultProblems({ verdict: 'clean', summary: 's', findings: [finding('F1', 'blocker')] })).toEqual(['verdict is "clean" but there are blocker or should-fix findings']);
    expect(resultProblems({ verdict: 'ok', findings: [{ id: 'F1', severity: 'major' }] })).toEqual([
      'verdict must be "clean" or "findings"',
      'summary is missing',
      'findings[0]: severity must be one of blocker, should-fix, note',
      'findings[0]: kind must be one of owner, layer, one-way, write, special-case, class, test, spec, leftover, exception, guidance',
      'findings[0]: finding is missing',
    ]);
  });
});
