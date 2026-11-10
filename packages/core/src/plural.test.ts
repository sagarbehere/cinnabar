import { describe, expect, it } from 'vitest';
import { listText, plural, pluralForm } from './plural';

describe('plural (R-13)', () => {
  it('[CMD-23] one, many and none', () => {
    expect(plural(1, 'task', 'tasks')).toBe('1 task');
    expect(plural(3, 'task', 'tasks')).toBe('3 tasks');
    expect(plural(0, 'view uses', 'views use')).toBe('0 views use');
    expect(pluralForm(1, 'This view uses', 'These views use')).toBe('This view uses');
    expect(pluralForm(2, 'This view uses', 'These views use')).toBe('These views use');
  });

  it('[CMD-59] [EXP-06] a list as a sentence writes it', () => {
    expect(listText([])).toBe('');
    expect(listText(['Mon'])).toBe('Mon');
    expect(listText(['Mon', 'Fri'])).toBe('Mon and Fri');
    expect(listText(['Mon', 'Wed', 'Fri'])).toBe('Mon, Wed and Fri');
    expect(listText(['a', 'b', 'c'], 'or')).toBe('a, b or c');
  });
});
