import { describe, expect, it } from 'vitest';
import { fastPlan, stillToTest } from './fast-plan';

describe('what verify:fast runs (ADR 205)', () => {
  it('only docs: their checks; with docs/spec, the unit tests too', () => {
    expect(fastPlan(['docs/progress.md'])).toMatchObject({ mode: 'docs', steps: ['docs:check', 'spec:check'] });
    expect(fastPlan(['docs/progress.md', 'docs/spec/data-model.md'])).toMatchObject({
      mode: 'docs',
      steps: ['docs:check', 'spec:check', 'test', 'arch:spec'],
    });
  });

  it('any code, or nothing changed: the checks and every unit test, never an end-to-end test or a snapshot', () => {
    for (const paths of [
      ['packages/core/src/tasks.ts'],
      ['docs/progress.md', 'tests/e2e/today.spec.ts'],
      ['packages/ui/tokens.css'],
      [],
    ]) {
      expect(fastPlan(paths)).toMatchObject({ mode: 'code', steps: ['verify:quick'] });
    }
  });
});

describe('the paths a pass must still test (ADR 122; review F1 of c9eba67)', () => {
  it('after a pass on this HEAD, every path that differs from the tree it passed, even one back at HEAD’s content or deleted', () => {
    // passed with a.ts, b.ts and a new c.ts; then a.ts put back to HEAD, c.ts deleted, a doc edited
    expect(stillToTest(['b.ts', 'docs/x.md'], ['a.ts', 'c.ts', 'docs/x.md']).sort()).toEqual([
      'a.ts',
      'c.ts',
      'docs/x.md',
    ]);
    expect(fastPlan(stillToTest(['b.ts', 'docs/x.md'], ['a.ts', 'c.ts', 'docs/x.md'])).mode).toBe('code');
  });

  it('a file still as it passed is left out; without a pass, every path changed since HEAD', () => {
    expect(stillToTest(['b.ts', 'docs/x.md'], ['docs/x.md'])).toEqual(['docs/x.md']);
    expect(stillToTest(['b.ts', 'docs/x.md'], [])).toEqual([]);
    expect(stillToTest(['b.ts', 'docs/x.md'], null)).toEqual(['b.ts', 'docs/x.md']);
  });
});
