import { describe, expect, it } from 'vitest';
import { fastPlan } from './fast-plan';

describe('what verify:fast runs (ADR 205)', () => {
  it('only docs: their checks; with docs/spec, the unit tests too', () => {
    expect(fastPlan(['docs/progress.md'])).toMatchObject({ mode: 'docs', steps: ['docs:check', 'spec:check'] });
    expect(fastPlan(['docs/progress.md', 'docs/spec/data-model.md'])).toMatchObject({ mode: 'docs', steps: ['docs:check', 'spec:check', 'test', 'arch:spec'] });
  });

  it('any code, or nothing changed: the checks and every unit test, never an end-to-end test or a snapshot', () => {
    for (const paths of [['packages/core/src/tasks.ts'], ['docs/progress.md', 'tests/e2e/today.spec.ts'], ['packages/ui/tokens.css'], []]) {
      expect(fastPlan(paths)).toMatchObject({ mode: 'code', steps: ['verify:quick'] });
    }
  });
});
