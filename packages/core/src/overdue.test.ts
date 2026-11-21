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
    expect(
      ['2026-09-26', today, '2026-09-28'].map((d) => dueState({ day: d, time: null }, { today, at: null }).state),
    ).toEqual(['overdue', 'today', 'later']);
  });

  it('[UI-99] a due time today is overdue from the minute after it; on another day the day decides', () => {
    const at = '2026-09-27T07:30:00.000Z'; // 09:30 in Stockholm
    expect(dueState({ day: today, time: '09:30' }, { today, at })).toEqual({
      state: 'today',
      overdueFrom: Date.parse('2026-09-27T07:31:00.000Z'),
    });
    expect(dueState({ day: today, time: '09:30' }, { today, at: '2026-09-27T07:30:45.000Z' })).toMatchObject({
      overdueFrom: Date.parse('2026-09-27T07:31:00.000Z'),
    }); // within its minute
    expect(dueState({ day: today, time: null }, { today, at: null })).toEqual({ state: 'today' }); // untimed: overdue tomorrow
    expect(dueState({ day: '2026-09-26', time: '23:00' }, { today, at })).toEqual({ state: 'overdue' });
    expect(dueState({ day: '2026-09-28', time: '08:00' }, { today, at })).toEqual({ state: 'later' });
  });
});
