import { describe, expect, it } from 'vitest';
import { BUILT_ENV, servesBuiltApp } from '../e2e/support/server';

describe('what the end-to-end tests run against (docs/process.md)', () => {
  it('[SYNC-22] the built app in the full run (E2E_BUILT) and on a slow machine; the dev server otherwise', () => {
    expect(servesBuiltApp({})).toBe(false);
    expect(servesBuiltApp({ [BUILT_ENV]: '1' })).toBe(true);
    expect(servesBuiltApp({ E2E_SLOW_MACHINE: '1' })).toBe(true);
  });
});
