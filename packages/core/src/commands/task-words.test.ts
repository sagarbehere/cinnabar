import { describe, expect, it } from 'vitest';
import { completeSubtasksQuestion, deleteTasksTitle } from './task-words';

describe('what the task commands say', () => {
  it('[TREE-11] one task: its title and its open subtasks; several: how many, and theirs', () => {
    expect(completeSubtasksQuestion({ tasks: [{ id: 'a', title: 'Plan trip' }], openSubtasks: ['b', 'c', 'd', 'e'] }))
      .toEqual({ message: 'Complete “Plan trip” and its 4 open subtasks?', only: 'Only this one' });
    expect(completeSubtasksQuestion({ tasks: [{ id: 'a', title: 'Plan trip' }], openSubtasks: ['b'] }))
      .toEqual({ message: 'Complete “Plan trip” and its 1 open subtask?', only: 'Only this one' });
    const three = ['a', 'b', 'c'].map((id) => ({ id, title: id }));
    expect(completeSubtasksQuestion({ tasks: three, openSubtasks: ['d', 'e', 'f', 'g', 'h', 'i', 'j'] }))
      .toEqual({ message: 'Complete 3 tasks and their 7 open subtasks?', only: 'Only these' });
  });

  it('[UI-50] deleting several selected tasks names how many', () => {
    expect(deleteTasksTitle(3)).toBe('Delete 3 tasks');
  });
});
