import { describe, expect, it } from 'vitest';
import { isLiveTask, type TaskState } from './query';

// [UI-53] OQ-21 (review F1 of a19bc88): a field typed in for a task saves only while the task is live.

describe('whether a task is still live', () => {
  it('[UI-53] open and done are live; in the Trash or deleted forever isn’t; a schema without task states says live', () => {
    const states: Record<string, TaskState> = { a: 'open', b: 'done', c: 'trash', d: 'gone' };
    const schema = { taskState: (id: string) => ({ state: states[id] ?? 'gone', title: id, kind: 'task' as const }) };
    expect(['a', 'b', 'c', 'd'].map((id) => isLiveTask(schema, id))).toEqual([true, true, false, false]);
    expect(isLiveTask({}, 'a')).toBe(true); // a test's schema, made without them
  });
});
