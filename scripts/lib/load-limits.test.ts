import { readdirSync } from 'node:fs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { REPO_ROOT } from './paths';
import {
  busyLoad,
  fullRunTimeoutFactor,
  hangBoundMs,
  quietWaitMs,
  scaledTimeout,
  slowMachineMs,
  timeoutFactor,
  unitTestTimeoutMs,
} from './load-limits';
import { SLOW_ENV } from '../../tests/e2e/support/server';

describe('ADR 217: the load limits, tunable by environment', () => {
  it('uses the defaults when nothing is set', () => {
    expect(timeoutFactor({})).toBe(1);
    expect(scaledTimeout(5_000, {})).toBe(5_000);
    expect(fullRunTimeoutFactor({})).toBe(5);
    expect(busyLoad({}, 14)).toBe(7);
    expect(quietWaitMs({})).toBe(600_000);
  });

  it('takes each override from its variable', () => {
    expect(scaledTimeout(5_000, { TIMEOUT_FACTOR: '6' })).toBe(30_000);
    expect(fullRunTimeoutFactor({ TIMEOUT_FACTOR: '2' })).toBe(2);
    expect(busyLoad({ LOAD_BUSY_FRACTION: '1.5' }, 14)).toBe(21);
    expect(quietWaitMs({ LOAD_QUIET_WAIT_MIN: '0.5' })).toBe(30_000);
  });

  it('stretches a wait on a slow machine by one factor, and a bound on waiting by both: the configs’ defaults and a test’s own alike', () => {
    expect([slowMachineMs(5_000, {}), slowMachineMs(5_000, { [SLOW_ENV]: '1' })]).toEqual([5_000, 25_000]);
    expect(hangBoundMs(5_000, {})).toBe(5_000);
    expect(hangBoundMs(5_000, { TIMEOUT_FACTOR: '2' })).toBe(10_000);
    expect(hangBoundMs(5_000, { [SLOW_ENV]: '1', TIMEOUT_FACTOR: '2' })).toBe(50_000);
  });

  it('gives Vitest’s tests 5 s as a bound, and a slow machine a replica test’s 30 s, never less than before one factor', () => {
    expect(unitTestTimeoutMs({})).toBe(5_000);
    expect(unitTestTimeoutMs({ TIMEOUT_FACTOR: '5' })).toBe(25_000);
    expect(unitTestTimeoutMs({ [SLOW_ENV]: '1' })).toBe(30_000);
    expect(unitTestTimeoutMs({ [SLOW_ENV]: '1', TIMEOUT_FACTOR: '5' })).toBe(150_000);
  });

  it('treats an empty variable as unset', () => {
    expect(timeoutFactor({ TIMEOUT_FACTOR: '' })).toBe(1);
  });

  it('refuses a value that is not a positive number', () => {
    expect(() => timeoutFactor({ TIMEOUT_FACTOR: 'five' })).toThrow('TIMEOUT_FACTOR=five');
    expect(() => busyLoad({ LOAD_BUSY_FRACTION: '0' }, 14)).toThrow('LOAD_BUSY_FRACTION=0');
    expect(() => quietWaitMs({ LOAD_QUIET_WAIT_MIN: '-1' })).toThrow('LOAD_QUIET_WAIT_MIN=-1');
  });
});

// Every Playwright config stretches Playwright's own timeouts (a test's 30 s, an expectation's 5 s) by the full run's
// factor, as a timeout there only catches a hang. The configs are the repo root's `playwright*.config.ts`, listed, not
// named, so a new one is held to it too.
const PLAYWRIGHT_CONFIGS = readdirSync(REPO_ROOT).filter((f) => /^playwright(\.[a-z]+)?\.config\.ts$/.test(f));

describe('ADR 217: Playwright configs under the full run', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.resetModules();
  });

  it('finds the configs', () => {
    expect(PLAYWRIGHT_CONFIGS).toEqual(expect.arrayContaining(['playwright.config.ts', 'playwright.visual.config.ts']));
  });

  it.each(PLAYWRIGHT_CONFIGS)('%s stretches the test and expectation timeouts by TIMEOUT_FACTOR', async (file) => {
    vi.stubEnv('TIMEOUT_FACTOR', '5');
    vi.stubEnv(SLOW_ENV, ''); // a slow machine's factor (the VPS) left out: empty reads as unset
    const config = (
      (await import(`${REPO_ROOT}/${file}`)) as { default: { timeout?: number; expect?: { timeout?: number } } }
    ).default;
    expect([config.timeout, config.expect?.timeout]).toEqual([150_000, 25_000]);
  });
});
