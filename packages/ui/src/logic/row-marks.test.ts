import { describe, expect, it } from 'vitest';
import { computed, ref } from 'vue';
import { rowMarks } from './row-marks';
import { rowKey } from './rows';

const task = (id: string, group?: string) => ({ kind: 'task', id, key: rowKey(id, group) });
const heading = (key: string) => ({ kind: 'group', key });

/** A list grouped by a choice: task a drawn in two groups, b and c in one. */
const rows = [heading('g:p1'), task('a', 'p1'), task('b', 'p1'), heading('g:p2'), task('a', 'p2'), task('c', 'p2')];

type Marked = ReturnType<Parameters<typeof rowMarks>[1]>;

/** The marks of `rows`, for a list state that a test changes. */
function marks(o: Partial<Marked> = {}) {
  const state = ref<Marked>({ selection: [], activeId: null, ...o });
  return {
    state,
    m: rowMarks(
      computed(() => rows),
      () => state.value,
    ),
  };
}

describe('what marks a task list’s rows', () => {
  it('[UI-54] a selected task is tinted on one of its rows: the one it was chosen on, else the cursor’s, else its first', () => {
    const { state, m } = marks({ selection: ['a', 'c'] });
    expect([...m.selected.value]).toEqual([rowKey('a', 'p1'), rowKey('c', 'p2')]);
    state.value = { ...state.value, activeId: rowKey('a', 'p2') };
    expect([...m.selected.value]).toContain(rowKey('a', 'p2'));
    state.value = { ...state.value, chosen: new Map([['a', rowKey('a', 'p1')]]) };
    expect([...m.selected.value]).toContain(rowKey('a', 'p1'));
  });

  it('[UI-54] whether the drawn row at an index is tinted, so tinted neighbours join into one block; a heading never is', () => {
    const { m } = marks({ selection: ['a', 'b'] });
    expect(rows.map((_, i) => m.selectedAt(i))).toEqual([false, true, true, false, false, false]);
    expect(m.selectedAt(rows.length)).toBe(false);
  });

  it('[UI-18] [UI-54] while a drag shows its line, the new parent’s nearest row above the line is lit; none without a line or a parent', () => {
    const { state, m } = marks();
    expect(m.litParent.value).toBeNull();
    state.value = { ...state.value, drag: { newParentId: 'a', line: { index: 5 } } };
    expect(m.litParent.value).toBe(rowKey('a', 'p2'));
    state.value = { ...state.value, drag: { newParentId: 'a', line: { index: 3 } } };
    expect(m.litParent.value).toBe(rowKey('a', 'p1'));
    state.value = { ...state.value, drag: { newParentId: 'a', line: null } };
    expect(m.litParent.value).toBeNull();
    state.value = { ...state.value, drag: { newParentId: null, line: { index: 5 } } };
    expect(m.litParent.value).toBeNull();
  });
});
