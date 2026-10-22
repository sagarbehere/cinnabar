import { describe, expect, it } from 'vitest';
import { inWebKit, ranInFastRun } from './phone';

describe('the phone project in the tiers (ADR 174)', () => {
  it('a phone test ran in a fast run that ran the phone project, whatever it chose; others only if chosen', () => {
    expect(ranInFastRun('phone', true, () => false)).toBe(true);
    expect(ranInFastRun('phone', false, () => false)).toBe(false); // a run that ran no end-to-end tests
    expect(ranInFastRun('chromium', true, () => false)).toBe(false);
    expect(ranInFastRun('webkit', true, () => true)).toBe(true);
  });

  it('the phone project is WebKit, for the full run’s WebKit handling; Chromium isn’t', () => {
    expect(['webkit', 'phone', 'chromium'].map(inWebKit)).toEqual([true, true, false]);
  });
});
