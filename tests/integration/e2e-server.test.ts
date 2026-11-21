import { describe, expect, it } from 'vitest';
import { BUILT_ENV, servesBuiltApp, SLOW_ENV, slowMachine } from '../e2e/support/server';

describe('what the end-to-end tests run against (docs/process.md)', () => {
  it('the built app in the full run (E2E_BUILT) and on a slow machine; the dev server otherwise', () => {
    // tooling: no product rule (R-201)
    expect(servesBuiltApp({})).toBe(false);
    expect(servesBuiltApp({ [BUILT_ENV]: '1' })).toBe(true);
    expect(servesBuiltApp({ [SLOW_ENV]: '1' })).toBe(true);
    expect([slowMachine({ [SLOW_ENV]: '1' }), slowMachine({ [BUILT_ENV]: '1' }), slowMachine({})]).toEqual([
      true,
      false,
      false,
    ]); // R-202: one reading
  });
});
