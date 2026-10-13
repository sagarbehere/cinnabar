import type { View } from '@cinnabar/core';
import { describe, expect, it } from 'vitest';
import { onRows, onTrashRow, onView, pinTarget } from './target';

const view = { id: 'v1', name: 'Today' } as View;
/** Stands in for ui's `taskOfKey` (a date group's row key is `<task id>@<date>`, [FILT-14]). */
const taskOf = (key: string) => key.split('@')[0] as string;
const live = () => ({ screen: 'list', selection: ['a', 'b'], activeId: 'b', trash: { selected: null as string | null } });

describe('pinned targets (ADR 055)', () => {
  it('[CMD-44] a pinned target is a copy: a later change to the selection doesn’t reach it', () => {
    const state = live();
    const t = pinTarget(state, view);
    state.selection.push('c');
    state.selection.splice(0, 1);
    state.activeId = 'c';
    expect(t).toEqual({ selection: ['a', 'b'], active: 'b', view, trash: undefined });
  });

  it('[CMD-32] in the Trash, a command acts on its row, not on the list’s selection', () => {
    const state = { ...live(), screen: 'trash', trash: { selected: 't1' } };
    const t = pinTarget(state, view);
    state.trash.selected = 't2';
    expect(t.selection).toEqual([]);
    expect(t.trash).toEqual({ selected: 't1' });
  });

  it('[CMD-51] on Help, Settings and the view editor, nothing is selected: the list’s selection is hidden', () => {
    for (const screen of ['help', 'settings', 'editor']) expect(pinTarget({ ...live(), screen }, view)).toMatchObject({ selection: [], trash: undefined });
  });

  it('[CMD-44] a surface that belongs to rows acts on them: row keys become task ids, the first row is active', () => {
    const t = onRows(pinTarget(live(), view), ['x@2026-10-02', 'x@2026-10-03', 'y'], taskOf);
    expect(t.selection).toEqual(['x', 'y']);
    expect(t.active).toBe('x@2026-10-02');
    expect(t.view).toBe(view);
  });

  it('[CMD-32] a Trash button acts on its own row', () => {
    expect(onTrashRow(pinTarget({ ...live(), screen: 'trash' }, view), 't9')).toMatchObject({ selection: [], trash: { selected: 't9' } });
  });

  it('a view’s own action names that view and no tasks', () => {
    expect(onView(view)).toEqual({ selection: [], active: null, view, trash: undefined });
  });
});
