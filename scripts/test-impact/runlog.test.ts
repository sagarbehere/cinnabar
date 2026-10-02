import { describe, expect, it } from 'vitest';
import { resultsFromReport } from './runlog';

// ADR 048, Q35: a test that failed and then passed on its retry is recorded as flaky, not passed.
describe('the run log reads Playwright\'s report', () => {
  it('passed, failed (twice), flaky (failed then passed) and skipped; ids are file:line', () => {
    const t = (status: string, results: string[]) => ({ projectName: 'chromium', status, results: results.map((r) => ({ status: r, duration: 100 })) });
    const report = {
      suites: [{
        title: 'a.spec.ts',
        specs: [
          { title: 'ok', file: 'a.spec.ts', line: 3, tests: [t('expected', ['passed'])] },
          { title: 'broken', file: 'a.spec.ts', line: 9, tests: [t('unexpected', ['failed', 'failed'])] },
          { title: 'shaky', file: 'a.spec.ts', line: 15, tests: [t('flaky', ['failed', 'passed'])] },
          { title: 'later', file: 'a.spec.ts', line: 21, tests: [t('skipped', ['skipped'])] },
        ],
      }],
    };
    expect(resultsFromReport(JSON.stringify(report)).map((r) => [r.id, r.status, r.duration])).toEqual([
      ['tests/e2e/a.spec.ts:3', 'passed', 100],
      ['tests/e2e/a.spec.ts:9', 'failed', 200],
      ['tests/e2e/a.spec.ts:15', 'flaky', 200],
      ['tests/e2e/a.spec.ts:21', 'skipped', 100],
    ]);
  });
});
