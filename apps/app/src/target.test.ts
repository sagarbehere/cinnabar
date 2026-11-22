import type { DrawnRow, View } from '@cinnabar/core';
import { describe, expect, it } from 'vitest';
import type { Shown } from './screen-keys';
import { onRows, onTrashRow, onView, pinTarget } from './target';

const view = { id: 'v1', name: 'Today' } as View;
/** Stands in for ui's `taskOfKey` (a date group's row key is `<task id>@<date>`, [FILT-14]). */
const taskOf = (key: string) => key.split('@')[0] as string;
const drawn: readonly DrawnRow[] = [
  { kind: 'task', id: 'a', depth: 0 },
  { kind: 'task', id: 'b', depth: 0 },
];
const live = () => ({
  screen: 'list' as Shown,
  selection: ['a', 'b'],
  activeId: 'b',
  trash: { selected: null as string | null },
});

describe('pinned targets (ADR 055)', () => {
  it('[CMD-44] a pinned target is a copy: a later change to the selection doesn’t reach it', () => {
    const state = live();
    const t = pinTarget(state, view, drawn);
    state.selection.push('c');
    state.selection.splice(0, 1);
    state.activeId = 'c';
    expect(t).toEqual({
      selection: ['a', 'b'],
      active: 'b',
      view,
      group: undefined,
      arranging: 'sidebar',
      drawn,
      trash: undefined,
    });
    expect(t.drawn).toBe(drawn); // [CMD-08] the rows as drawn, by reference (ADR 166)
  });

  it('[CMD-32] in the Trash, a command acts on its row, not on the list’s selection', () => {
    const state = { ...live(), screen: 'trash' as Shown, trash: { selected: 't1' } };
    const t = pinTarget(state, view, drawn);
    state.trash.selected = 't2';
    expect(t.selection).toEqual([]);
    expect(t.trash).toEqual({ selected: 't1' });
  });

  it('[CMD-51] [UI-83] on Help, Settings, the view editor and the phone’s views screen, nothing is selected: the list’s selection is hidden', () => {
    for (const screen of ['help', 'settings', 'editor', 'views'] as const)
      expect(pinTarget({ ...live(), screen }, view, drawn)).toMatchObject({
        selection: [],
        drawn: undefined,
        trash: undefined,
      });
  });

  it('[CMD-44] a surface that belongs to rows acts on them: row keys become task ids, the first row is active', () => {
    const t = onRows(pinTarget(live(), view, drawn), ['x@2026-10-02', 'x@2026-10-03', 'y'], taskOf);
    expect(t.selection).toEqual(['x', 'y']);
    expect(t.active).toBe('x@2026-10-02');
    expect(t.view).toBe(view);
  });

  it('[CMD-32] a Trash button acts on its own row', () => {
    expect(onTrashRow(pinTarget({ ...live(), screen: 'trash' }, view, drawn), 't9')).toMatchObject({
      selection: [],
      trash: { selected: 't9' },
    });
  });

  it('a view’s own action names that view and no tasks', () => {
    expect(onView(view, 'settings')).toEqual({
      selection: [],
      active: null,
      view,
      group: undefined,
      drawn: undefined,
      trash: undefined,
      arranging: 'settings',
    });
  });
});
