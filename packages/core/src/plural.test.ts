import { describe, expect, it } from 'vitest';
import { plural, pluralForm } from './plural';

describe('plural (R-13)', () => {
  it('[CMD-23] one, many and none', () => {
    expect(plural(1, 'task', 'tasks')).toBe('1 task');
    expect(plural(3, 'task', 'tasks')).toBe('3 tasks');
    expect(plural(0, 'view uses', 'views use')).toBe('0 views use');
    expect(pluralForm(1, 'This view uses', 'These views use')).toBe('This view uses');
    expect(pluralForm(2, 'This view uses', 'These views use')).toBe('These views use');
  });
});
