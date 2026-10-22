import { spawnSync } from 'node:child_process';
import { describe, expect, it } from 'vitest';
import { browserNote, browsersFor, parseLaunches } from './browsers';
import { REPO_ROOT } from '../lib/paths';
import { testDir } from '../../tests/setup/test-dir';

// ADR 067: the tiers launch their browsers before their end-to-end steps.

describe('the browser check before end-to-end steps (ADR 067)', () => {
  it('a tier checks the browsers it is about to use, and none when it runs no end-to-end test or snapshot', () => {
    expect(browsersFor('fast', { e2e: true, visual: true })).toEqual(['chromium']);
    expect(browsersFor('fast', { e2e: false, visual: true })).toEqual(['chromium']);
    expect(browsersFor('fast', { e2e: false, visual: false })).toEqual([]);
    expect(browsersFor('fast', { e2e: true, visual: false, phone: true })).toEqual(['chromium', 'webkit']); // ADR 174: a chosen phone test
    expect(browsersFor('full', { e2e: true, visual: true })).toEqual(['chromium', 'webkit']);
    expect(browsersFor('full', { e2e: false, visual: false })).toEqual([]); // the docs plan
  });

  it('reads the check’s launches from its last line', () => {
    const stdout = 'some warning\n[{"browser":"chromium"},{"browser":"webkit","error":"Executable doesn\'t exist at /x"}]\n';
    expect(parseLaunches(['chromium', 'webkit'], { stdout, stderr: '', status: 1 })).toEqual([
      { browser: 'chromium' }, { browser: 'webkit', error: 'Executable doesn\'t exist at /x' },
    ]);
  });

  it('a check that didn’t print its launches fails every browser, with what it said, never passes', () => {
    expect(parseLaunches(['chromium'], { stdout: '', stderr: 'Error: Cannot find module \'@playwright/test\'\n  at …', status: 1 })).toEqual([
      { browser: 'chromium', error: 'the browser check failed: Error: Cannot find module \'@playwright/test\'' },
    ]);
    expect(parseLaunches(['chromium', 'webkit'], { stdout: '[{"browser":"chromium"}]', stderr: '', status: 0 })).toHaveLength(2); // one missing
    expect(parseLaunches(['chromium', 'webkit'], { stdout: '[{"browser":"chromium"}]', stderr: '', status: 0 }).every((l) => l.error)).toBe(true);
    expect(parseLaunches(['webkit'], { stdout: '', stderr: '', status: null })).toEqual([{ browser: 'webkit', error: 'the browser check failed: exited with null' }]);
  });

  it('says which browser, why, and the fix; nothing when every browser launched', () => {
    expect(browserNote([{ browser: 'chromium' }, { browser: 'webkit' }], '/repo')).toBeNull();
    expect(browserNote([], '/repo')).toBeNull();
    expect(browserNote([{ browser: 'chromium', error: 'Executable doesn’t exist at /x' }, { browser: 'webkit' }], '/repo')).toBe(
      'Playwright’s browsers didn’t launch: chromium (Executable doesn’t exist at /x). Run `npx playwright install chromium webkit` in /repo. ' +
      'The end-to-end tests and snapshots didn’t run, so there is no escape, flaky or SLOWER analysis (ADR 067).',
    );
  });

  it('the check itself fails a browser that isn’t installed, naming the missing executable', () => {
    const empty = testDir('no-browsers');
    const r = spawnSync('npx', ['tsx', 'scripts/check-browsers.ts', REPO_ROOT, 'chromium'], {
      cwd: REPO_ROOT, encoding: 'utf8', env: { ...process.env, PLAYWRIGHT_BROWSERS_PATH: empty },
    });
    expect(r.status).toBe(1);
    const [launch] = parseLaunches(['chromium'], r);
    expect(launch?.error).toMatch(/Executable doesn't exist at .*no-browsers-/);
  });
});
