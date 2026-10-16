import { describe, expect, it } from 'vitest';
import { dueState, isOverdue } from './overdue';
import { FIXTURE_TODAY } from '@cinnabar/filter/testing';

const today = FIXTURE_TODAY;

describe('overdue', () => {
  it('[UI-08] [VIEW-10] an open task whose do date is before today is overdue; a done one, or one due today, isn’t', () => {
    expect(isOverdue({ status: 'open', do_date: '2026-09-26' }, today)).toBe(true);
    expect(isOverdue({ status: 'open', do_date: today }, today)).toBe(false);
    expect(isOverdue({ status: 'done', do_date: '2026-09-01' }, today)).toBe(false);
    expect(isOverdue({ status: 'open', do_date: null }, today)).toBe(false);
  });

  it('[UI-12] a due date is overdue before today, then today, then later', () => {
    expect(['2026-09-26', today, '2026-09-28'].map((d) => dueState(d, today))).toEqual(['overdue', 'today', 'later']);
  });
});
