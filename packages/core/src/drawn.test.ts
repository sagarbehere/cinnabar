import { describe, expect, it } from 'vitest';
import { drawnAboveAll, drawnNeighbour, drawnOrder, type DrawnRow } from './drawn';

const task = (id: string, depth = 0): DrawnRow => ({ kind: 'task', id, depth });
const heading: DrawnRow = { kind: 'group' };

describe('the list as drawn (ADR 166)', () => {
  it('[CMD-08] [TREE-06] drawnOrder: by first drawn row, whatever order they came in; ids not drawn last, as they came', () => {
    const drawn = [task('C'), task('A'), heading, task('B'), task('A')];
    expect(drawnOrder(drawn, ['A', 'X', 'B', 'C', 'Y'])).toEqual(['C', 'A', 'B', 'X', 'Y']);
  });

  it('[CMD-08] drawnNeighbour above: the nearest task drawn above at its depth, past deeper rows', () => {
    const drawn = [task('P'), task('P1', 1), task('Q'), task('Q1', 1), task('Q2', 1), task('R')];
    expect(drawnNeighbour(drawn, 'R', -1, new Set())).toBe('Q'); // past Q's subtasks
    expect(drawnNeighbour(drawn, 'Q2', -1, new Set())).toBe('Q1');
    expect(drawnNeighbour(drawn, 'Q1', -1, new Set())).toBeNull(); // the parent's row ends the search
    expect(drawnNeighbour(drawn, 'P', -1, new Set())).toBeNull();
  });

  it('[CMD-08] drawnNeighbour above: not a task that moves, and not across a group heading', () => {
    const drawn = [task('A'), task('B'), task('C'), heading, task('D')];
    expect(drawnNeighbour(drawn, 'C', -1, new Set(['B', 'C']))).toBe('A');
    expect(drawnNeighbour(drawn, 'D', -1, new Set())).toBeNull();
  });

  it('[CMD-08] drawnNeighbour above: a task drawn twice counts at its first row; one not drawn has none', () => {
    const drawn = [task('A'), task('P'), heading, task('B'), task('P')];
    expect(drawnNeighbour(drawn, 'P', -1, new Set())).toBe('A');
    expect(drawnNeighbour(drawn, 'gone', -1, new Set())).toBeNull();
  });

  it('[CMD-09] drawnNeighbour below: the next task drawn at its depth, past its subtasks; none past a shallower row', () => {
    const drawn = [task('P'), task('P1', 1), task('P2', 1), task('Q'), task('Q1', 1)];
    expect(drawnNeighbour(drawn, 'P', 1, new Set())).toBe('Q');
    expect(drawnNeighbour(drawn, 'P1', 1, new Set())).toBe('P2');
    expect(drawnNeighbour(drawn, 'P2', 1, new Set())).toBeNull();
    expect(drawnNeighbour(drawn, 'Q', 1, new Set())).toBeNull();
  });

  it('[CMD-08] B-104: drawnAboveAll gives every task what drawnNeighbour above gives it, in one pass', () => {
    const lists: [DrawnRow[], Set<string>][] = [
      [[task('P'), task('P1', 1), task('Q'), task('Q1', 1), task('Q2', 1), task('R')], new Set()],
      [[task('A'), task('B'), task('C'), heading, task('D')], new Set(['B', 'C'])],
      [[task('A'), task('P'), heading, task('B'), task('P')], new Set()],
      [[task('A'), task('B', 2), task('C', 1), task('D', 2), task('E'), task('F', 2)], new Set(['C'])], // a depth skipped, then a shallower row
      [
        [task('A'), ...Array.from({ length: 50 }, (_, i) => task(`T${i}`))],
        new Set(Array.from({ length: 50 }, (_, i) => `T${i}`)),
      ], // a flat list, all but the first moving
    ];
    for (const [drawn, moving] of lists) {
      const above = drawnAboveAll(drawn, moving);
      for (const r of drawn)
        if (r.kind === 'task') expect(above.get(r.id), r.id).toBe(drawnNeighbour(drawn, r.id, -1, moving));
    }
    expect(drawnAboveAll([task('A')], new Set()).get('gone')).toBeUndefined(); // one not drawn: none (the caller reads it as null)
  });
});
