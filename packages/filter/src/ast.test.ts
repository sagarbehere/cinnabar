import { describe, expect, it } from 'vitest';
import { isRelDate, NAMED_REL_DATES } from './ast';

describe('relative dates', () => {
  it('[FILT-09] [DROP-02] a stored relative date is a named one or a whole number of days from today', () => {
    for (const name of NAMED_REL_DATES) expect(isRelDate(name), name).toBe(true);
    expect(isRelDate({ offsetDays: -2 })).toBe(true);
    for (const bad of ['next_week', 'someday', { offsetDays: 1.5 }, { nextDays: 7 }, null, 3]) expect(isRelDate(bad), JSON.stringify(bad)).toBe(false);
  });
});
