import { describe, expect, it } from 'vitest';
import { busyLoad, fullRunTimeoutFactor, quietWaitMs, scaledTimeout, timeoutFactor } from './load-limits';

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

  it('treats an empty variable as unset', () => {
    expect(timeoutFactor({ TIMEOUT_FACTOR: '' })).toBe(1);
  });

  it('refuses a value that is not a positive number', () => {
    expect(() => timeoutFactor({ TIMEOUT_FACTOR: 'five' })).toThrow('TIMEOUT_FACTOR=five');
    expect(() => busyLoad({ LOAD_BUSY_FRACTION: '0' }, 14)).toThrow('LOAD_BUSY_FRACTION=0');
    expect(() => quietWaitMs({ LOAD_QUIET_WAIT_MIN: '-1' })).toThrow('LOAD_QUIET_WAIT_MIN=-1');
  });
});
