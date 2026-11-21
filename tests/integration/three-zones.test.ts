import { describe, expect, it } from 'vitest';
import { ON_THREE_ZONES, READS_TIME } from '../../vitest.config';

// ADR 073 decision 8, R-474, D162: the tests that read dates or times run under three host zones, derived, not listed.
describe('the files that run under three time zones', () => {
  it('[DATA-03] take the hand list’s four and Phase 6’s zone tests, so an empty or narrow derivation can’t pass', () => {
    for (const f of [
      'packages/filter/src/compile.test.ts',
      'packages/core/src/clock.test.ts',
      'packages/core/src/dates.test.ts',
      'packages/ui/src/logic/format.test.ts',
    ])
      expect(ON_THREE_ZONES).toContain(f);
    for (const f of ['shown-date', 'date-property-times', 'reminders'])
      expect(
        ON_THREE_ZONES.some((x) => x.endsWith(`/${f}.test.ts`)),
        f,
      ).toBe(true);
  });

  it('[DATA-03] see a module of times imported, a clock or an instant made, or a zone named; not a test of something else', () => {
    for (const text of [
      "import { zonedInstant } from './clock';",
      "import { addDays } from '@cinnabar/filter/dates';",
      "import { planReminders } from './reminders';",
      'const clock = fixedClock(TODAY, HERE);',
      "const at = { timeZone: 'UTC', timeFormat: '24h' };",
      'const d = new Date(iso);',
      "const s = d.toLocaleDateString('en-GB');",
      'const z = Intl.DateTimeFormat().resolvedOptions();',
      'const h = d.getHours();',
    ])
      expect(READS_TIME.test(text), text).toBe(true);
    for (const text of ["import { ordinal } from './text-order';", "const z = 'zone';", 'const times = 3;'])
      expect(READS_TIME.test(text), text).toBe(false);
  });
});
