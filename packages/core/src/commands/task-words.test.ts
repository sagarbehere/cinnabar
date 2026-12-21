import { describe, expect, it } from 'vitest';
import {
  checkboxLabel,
  completedText,
  completeSubtasksQuestion,
  completeTasksTitle,
  completeVerb,
  deleteTasksTitle,
  reopensAll,
  selectedTasksText,
} from './task-words';
import { reopenedLabel } from './step-events';

describe('what the task commands say', () => {
  it('[TREE-11] one task: its title and its open subtasks; several: how many, and theirs', () => {
    expect(
      completeSubtasksQuestion({ tasks: [{ id: 'a', title: 'Plan trip' }], openSubtasks: ['b', 'c', 'd', 'e'] }),
    ).toEqual({
      title: 'Complete subtasks?',
      message: 'Complete “Plan trip” and its 4 open subtasks?',
      all: 'Complete all',
      only: 'Only this one',
    });
    expect(completeSubtasksQuestion({ tasks: [{ id: 'a', title: 'Plan trip' }], openSubtasks: ['b'] })).toMatchObject({
      message: 'Complete “Plan trip” and its 1 open subtask?',
      only: 'Only this one',
    });
    const three = ['a', 'b', 'c'].map((id) => ({ id, title: id }));
    expect(completeSubtasksQuestion({ tasks: three, openSubtasks: ['d', 'e', 'f', 'g', 'h', 'i', 'j'] })).toEqual({
      title: 'Complete subtasks?',
      message: 'Complete 3 tasks and their 7 open subtasks?',
      all: 'Complete all',
      only: 'Only these',
    });
  });

  it('[UI-50] deleting several selected tasks names how many', () => {
    expect(deleteTasksTitle(3)).toBe('Delete 3 tasks');
  });

  it('[UI-51] the pane for several tasks: how many are selected, and its Complete or Reopen for all', () => {
    expect(selectedTasksText(3)).toBe('3 tasks selected');
    expect(completeTasksTitle(3, false)).toBe('Complete 3 tasks');
    expect(completeTasksTitle(2, true)).toBe('Reopen 2 tasks');
  });

  it('[CMD-26] Complete / reopen reopens only when none of its tasks is open, and its verb says so (R-289)', () => {
    const open = { status: 'open' };
    const done = { status: 'done' };
    expect([reopensAll([done, done]), reopensAll([done, open]), reopensAll([open])]).toEqual([true, false, false]);
    expect(reopensAll([])).toBe(true); // nothing open: the command completes nothing; a label for nothing selected is its caller's (`allSelectedDone`)
    expect([completeVerb(true), completeVerb(false), completeTasksTitle(2, true)]).toEqual([
      'Reopen',
      'Complete',
      'Reopen 2 tasks',
    ]);
  });

  it('[UI-61] [CMD-33] [UI-104] a checkbox, a completion and a reopening name the task, or how many', () => {
    // a screen reader hears the same name in either state; the state is `aria-checked`
    expect([checkboxLabel('Call plumber'), checkboxLabel(undefined)]).toEqual([
      'Complete Call plumber',
      'Complete task',
    ]);
    expect(completedText([{ id: 'a' }], 2, () => 'Party')).toBe('Completed “Party” and 2 subtasks');
    expect(completedText([{ id: 'a' }, { id: 'b' }], 0, () => 'X')).toBe('Completed 2 tasks');
    expect(completedText([{ id: 'a' }], 0, () => undefined)).toBe('Completed a task');
    expect([reopenedLabel(['Plan trip']), reopenedLabel(['a', 'b'])]).toEqual([
      'Reopened “Plan trip”',
      'Reopened 2 tasks',
    ]);
  });
});
