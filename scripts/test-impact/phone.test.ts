import { describe, expect, it } from 'vitest';
import { inWebKit } from './phone';

describe('the phone project in the tiers (ADR 174)', () => {
  it('the phone project is WebKit, for the full run’s WebKit handling; Chromium isn’t', () => {
    expect(['webkit', 'phone', 'chromium'].map(inWebKit)).toEqual([true, true, false]);
  });
});
