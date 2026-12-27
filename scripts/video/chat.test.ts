import { describe, expect, it } from 'vitest';
import { sessionSpans, toolLabel, toolLine } from './chat';
import type { Placed } from './timeline';

const beat = (id: string, start: number, end: number): Placed =>
  ({ id, kind: 'voice', lines: [], clips: [], lengthSec: end - start, start, end, sentences: [] }) as Placed;
const placed = [beat('ask', 10, 20), beat('undo', 20, 28)];

describe('the social cut’s Claude Code window', () => {
  it('names an MCP server’s tool as Claude Code does', () => {
    expect(toolLabel('mcp__cinnabar__create_task')).toBe('cinnabar · create_task');
    expect(toolLabel('Read')).toBe('Read');
  });

  it('shows a call’s first plain arguments as given, a long value cut', () => {
    const input = {
      title: 'Book the cleaners',
      parent_id: '20-18C3hTKnZZ_Wg97oT_A',
      deadline: '2026-12-30',
      parent: { id: 'x' },
      notes: 'n'.repeat(40),
    };
    expect(toolLine('mcp__cinnabar__create_task', input)).toBe(
      `cinnabar · create_task(title: "Book the cleaners", deadline: "2026-12-30", notes: "${'n'.repeat(25)}"…)`,
    );
    expect(toolLine('mcp__cinnabar__undo', {})).toBe('cinnabar · undo()');
  });

  it('shows each line as it came, counts the seconds while Claude works, and keeps the session to the last beat’s end', () => {
    const marks = [
      { name: 'ask:add', text: 'Add a task.', at: 11 },
      { name: 'tool:add', text: 'cinnabar · create_task()', at: 13.5 },
      { name: 'answer:add', text: 'Added.', at: 14.2 },
      { name: 'ask:undo', text: 'Undo it.', at: 21 },
      { name: 'answer:undo', text: 'Undone.', at: 22.5 },
    ];
    const spans = sessionSpans(marks, placed);
    expect(spans.map((s) => [s.start, s.end])).toEqual([
      [11, 12],
      [12, 13],
      [13, 13.5],
      [13.5, 14],
      [14, 14.2], // the counter ticks on to 3 s just before the answer
      [14.2, 21],
      [21, 22],
      [22, 22.5],
      [22.5, 28],
    ]);
    expect(spans[0]?.lines).toEqual([
      { kind: 'prompt', text: 'Add a task.' },
      { kind: 'working', text: 'Working… 0 s' },
    ]);
    expect(spans[3]?.lines.map((l) => l.text)).toEqual(['Add a task.', 'cinnabar · create_task()', 'Working… 2 s']);
    expect(spans.at(-1)?.lines.map((l) => l.text)).toEqual([
      'Add a task.',
      'cinnabar · create_task()',
      'Added.',
      'Undo it.',
      'Undone.',
    ]);
  });

  it('draws nothing when nothing was asked; refuses a session left waiting or a mark without words', () => {
    expect(sessionSpans([], placed)).toEqual([]);
    expect(() => sessionSpans([{ name: 'ask:add', text: 'Add.', at: 11 }], placed)).toThrow('not an answer');
    expect(() => sessionSpans([{ name: 'answer:add', at: 11 }], placed)).toThrow('no words');
  });
});
