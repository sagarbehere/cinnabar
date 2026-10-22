import { describe, expect, it } from 'vitest';
import { choosesPhoneTests, fastProjects } from './phone';

const files: Record<string, string> = {
  'tests/e2e/rows.spec.ts': "test('@phone a row at a phone size', …)",
  'tests/e2e/keys.spec.ts': "test('[CMD-27] Enter adds a task', …)",
  'tests/e2e/phones-word.spec.ts': "test('the @phoney menu', …)", // a word that starts with it isn't the tag
};
const read = (f: string) => files[f] ?? null;

describe('the phone project in verify:fast (ADR 174)', () => {
  it('runs when a chosen file, or a test in one, holds a @phone test', () => {
    expect(choosesPhoneTests(['tests/e2e/rows.spec.ts'], read)).toBe(true);
    expect(choosesPhoneTests(['tests/e2e/keys.spec.ts', 'tests/e2e/rows.spec.ts:12'], read)).toBe(true);
    expect(fastProjects(true)).toEqual(['--project=chromium', '--project=phone']);
  });

  it('doesn’t otherwise: a desktop file, a deleted one, a word that only starts with the tag', () => {
    expect(choosesPhoneTests(['tests/e2e/keys.spec.ts:3', 'tests/e2e/gone.spec.ts', 'tests/e2e/phones-word.spec.ts'], read)).toBe(false);
    expect(choosesPhoneTests([], read)).toBe(false);
    expect(fastProjects(false)).toEqual(['--project=chromium']);
  });
});
