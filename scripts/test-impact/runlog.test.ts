import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { describe, expect, it } from 'vitest';
import { join } from 'node:path';
import { EMPTY_REPORT, resultsFromFile, resultsFromReport, testId } from './runlog';
import { REPO_ROOT } from '../lib/paths';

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

  it('a test that is meant to fail (`test.fail()`) passes when it fails, and fails when it passes (the full run of 2d3d420)', () => {
    const t = (status: string, results: string[]) => ({ projectName: 'chromium', status, results: results.map((r) => ({ status: r, duration: 100 })) });
    const report = {
      suites: [{
        title: 'guard.spec.ts',
        specs: [
          { title: 'meant to fail, fails', file: 'guard.spec.ts', line: 8, tests: [t('expected', ['failed'])] },
          { title: 'meant to fail, passes', file: 'guard.spec.ts', line: 12, tests: [t('unexpected', ['passed'])] },
        ],
      }],
    };
    expect(resultsFromReport(JSON.stringify(report)).map((r) => [r.id, r.status])).toEqual([
      ['tests/e2e/guard.spec.ts:8', 'passed'],
      ['tests/e2e/guard.spec.ts:12', 'failed'],
    ]);
  });

  it('one id for a test, from the recorder (an absolute path) and from the report (relative to its test folder)', () => {
    const repo = REPO_ROOT;
    expect(testId(join(repo, 'tests/e2e/a.spec.ts'), 5)).toBe('tests/e2e/a.spec.ts:5');
    expect(testId('a.spec.ts', 5)).toBe('tests/e2e/a.spec.ts:5');
    expect(testId('stories.spec.ts', 7, 'tests/visual')).toBe('tests/visual/stories.spec.ts:7');
  });
});

describe('a report read from its file (R-166)', () => {
  it('no report: none when its step failed or didn’t run; a step that passed without one throws', () => {
    const dir = mkdtempSync(join(tmpdir(), 'report-'));
    try {
      const path = join(dir, 'e2e.json');
      expect(resultsFromFile(path, { passed: false })).toEqual([]);
      expect(() => resultsFromFile(path, { passed: true })).toThrow(/wrote no report/);
      writeFileSync(path, EMPTY_REPORT); // a skipped step's (the snapshots off macOS): a pass with no tests
      expect(resultsFromFile(path, { passed: true })).toEqual([]);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
