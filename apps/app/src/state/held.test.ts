import type { DecodedTask, OutlineItem, UndoEntry } from '@cinnabar/core';
import { markRaw } from 'vue';
import { describe, expect, it } from 'vitest';
import type { Linger } from './app-state';
import { heldDataOf, heldIdsOf, heldRowsOf, heldStepOf } from './held';

const item = (id: string, depth = 0): OutlineItem => ({ id, depth, matched: true, dimmed: false });
const step = (label: string): UndoEntry => ({
  label,
  set: { forward: [], backward: [], completions: [] } as unknown as UndoEntry['set'],
});

describe('[CMD-61] the held rows, read from the lingering tasks', () => {
  it('[CMD-61] each hold’s rows and data, and the step a held row came from (its task’s or a subtask’s); a countdown or a completion holds none', () => {
    const [first, second] = [step('Completed “Water plants”'), step('Completed “Standup”')];
    const water = { id: 'water', status: 'done', kind: 'task' } as unknown as DecodedTask;
    const lingering = new Map<string, Linger>([
      [
        'water',
        {
          kind: 'series',
          status: 'open',
          startedAt: null,
          hold: markRaw({
            handle: first,
            held: { index: 1, items: [item('water'), item('pot', 1)] },
            rows: new Map([['water', water]]),
            stamps: new Map(),
          }),
        },
      ],
      [
        'standup',
        {
          kind: 'series',
          status: 'open',
          startedAt: null,
          hold: markRaw({
            handle: second,
            held: { index: 3, items: [item('standup')] },
            rows: new Map(),
            stamps: new Map(),
          }),
        },
      ],
      ['plain', { kind: 'completion', status: 'done', startedAt: null }],
    ]);
    expect([...heldIdsOf(lingering)]).toEqual(['water', 'pot', 'standup']);
    expect(heldRowsOf(lingering).map((h) => h.index)).toEqual([1, 3]);
    expect(heldDataOf(lingering).get('water')).toBe(water);
    expect([heldStepOf(lingering, 'pot'), heldStepOf(lingering, 'standup'), heldStepOf(lingering, 'plain')]).toEqual([
      first,
      second,
      undefined,
    ]);
  });
});
