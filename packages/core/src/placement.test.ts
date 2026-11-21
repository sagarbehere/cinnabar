import { describe, expect, it } from 'vitest';
import { entryPlacement, levelSorted } from './placement';
import type { View } from './views';

type Sorted = Pick<View, 'sort' | 'hierarchy_mode'>;
const manual: Sorted = { sort: { kind: 'manual' }, hierarchy_mode: 'context' };
const byFields = (
  field: string,
  dir: 'asc' | 'desc',
  subtasks?: boolean,
  hierarchy_mode: 'context' | 'flat' = 'context',
): Sorted => ({
  sort: { kind: 'fields', fields: [{ field, dir }], ...(subtasks === undefined ? {} : { subtasks }) },
  hierarchy_mode,
});

describe('where the entry row goes', () => {
  it('[CMD-29] a manually ordered level keeps the place asked for', () => {
    for (const place of ['first', 'last', { after: 't1' }] as const)
      expect(entryPlacement(manual, null, place)).toEqual(place);
  });

  it('[CMD-29] a sorted level puts it where the sort will put a new task: the top for newest first, else the end', () => {
    expect(entryPlacement(byFields('created_at', 'desc'), null, { after: 't1' })).toBe('first');
    expect(entryPlacement(byFields('updated_at', 'desc'), null, 'last')).toBe('first');
    expect(entryPlacement(byFields('created_at', 'asc'), null, 'first')).toBe('last');
    expect(entryPlacement(byFields('due_date', 'desc'), null, 'first')).toBe('last');
  });

  it('[VIEW-11] a sort this version can’t read places the entry row as a manual one does (R-72)', () => {
    const unknown = { sort: { kind: 'smart' }, hierarchy_mode: 'context' as const };
    expect(levelSorted(unknown, null)).toBe(false);
    expect(entryPlacement(unknown, null, { after: 't1' })).toEqual({ after: 't1' });
  });

  it('[VIEW-11] subtasks are sorted unless "Sort subtasks too" is off, and always in a flat view', () => {
    expect(levelSorted(byFields('due_date', 'asc'), 'parent')).toBe(true);
    expect(levelSorted(byFields('due_date', 'asc', false), null)).toBe(true);
    expect(levelSorted(byFields('due_date', 'asc', false), 'parent')).toBe(false);
    expect(levelSorted(byFields('due_date', 'asc', false, 'flat'), 'parent')).toBe(true);
    expect(entryPlacement(byFields('created_at', 'desc', false), 'parent', { after: 't1' })).toEqual({ after: 't1' });
  });
});
