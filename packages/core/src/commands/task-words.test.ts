import { describe, expect, it } from 'vitest';
import {
  checkboxLabel,
  completedText,
  completeSubtasksQuestion,
  completeTasksTitle,
  completeVerb,
  deleteTasksTitle,
  doneWord,
  kindTitle,
  namedKind,
  reopensAll,
  reopenWord,
  selectedTasksText,
  undoCompletionTitle,
} from './task-words';
import { reopenedLabel } from './step-events';

describe('what the task commands say', () => {
  it('[TREE-11] one task: its title and its open subtasks; several: how many, and theirs', () => {
    expect(
      completeSubtasksQuestion({
        tasks: [{ id: 'a', title: 'Plan trip', kind: 'task' }],
        openSubtasks: ['b', 'c', 'd', 'e'],
      }),
    ).toEqual({
      title: 'Complete subtasks?',
      message: 'Complete “Plan trip” and its 4 open subtasks?',
      all: 'Complete all',
      only: 'Only this one',
    });
    expect(
      completeSubtasksQuestion({ tasks: [{ id: 'a', title: 'Plan trip', kind: 'task' }], openSubtasks: ['b'] }),
    ).toMatchObject({
      message: 'Complete “Plan trip” and its 1 open subtask?',
      only: 'Only this one',
    });
    const three = ['a', 'b', 'c'].map((id) => ({ id, title: id, kind: 'task' as const }));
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
    expect(completeTasksTitle(3, false, 'task')).toBe('Complete 3 tasks');
    expect(completeTasksTitle(2, true, 'task')).toBe('Reopen 2 tasks');
  });

  it('[CMD-26] Complete / reopen reopens only when none of its tasks is open, and its verb says so (R-289)', () => {
    const open = { status: 'open' };
    const done = { status: 'done' };
    expect([reopensAll([done, done]), reopensAll([done, open]), reopensAll([open])]).toEqual([true, false, false]);
    expect(reopensAll([])).toBe(true); // nothing open: the command completes nothing; a label for nothing selected is its caller's (`allSelectedDone`)
    expect([completeVerb(true, 'task'), completeVerb(false, 'task'), completeTasksTitle(2, true, 'task')]).toEqual([
      'Reopen',
      'Complete',
      'Reopen 2 tasks',
    ]);
  });

  it('[UI-122] ADR 260 decision 11: a selection is named by what it holds: reminders only when every one is a reminder', () => {
    expect(namedKind(['reminder', 'reminder'])).toBe('reminder');
    expect(namedKind(['reminder', 'task'])).toBe('task'); // any task among them: completing is the general act
    expect(namedKind([])).toBe('task');
  });

  it('[UI-122] ADR 260 decision 10: a reminder is dismissed where a task is completed, in every word of its completion', () => {
    expect([completeVerb(false, 'reminder'), completeVerb(true, 'reminder')]).toEqual(['Dismiss', 'Undismiss']);
    expect([completeTasksTitle(3, false, 'reminder'), completeTasksTitle(1, true, 'reminder')]).toEqual([
      'Dismiss 3 reminders',
      'Undismiss 1 reminder',
    ]);
    // a screen reader hears the same name in either state; the state is `aria-checked`
    expect([checkboxLabel('reminder', 'Dentist'), checkboxLabel('task', 'Call plumber')]).toEqual([
      'Dismiss Dentist',
      'Complete Call plumber',
    ]);
    expect([checkboxLabel('reminder', undefined), checkboxLabel('task', undefined)]).toEqual([
      'Dismiss reminder',
      'Complete task',
    ]);
    expect(completedText([{ id: 'a' }], 0, () => 'Dentist', 'reminder')).toBe('Dismissed “Dentist”');
    expect(completedText([{ id: 'a' }], 2, () => 'Party', 'reminder')).toBe(
      'Dismissed “Party” and completed 2 subtasks',
    );
    expect(completedText([{ id: 'a' }, { id: 'b' }], 0, () => 'X', 'reminder')).toBe('Dismissed 2 reminders');
    expect(completedText([{ id: 'a' }], 0, () => undefined, 'reminder')).toBe('Dismissed a reminder');
    expect([reopenedLabel(['Dentist'], 'reminder'), reopenedLabel(['a', 'b'], 'reminder')]).toEqual([
      'Undismissed “Dentist”',
      'Undismissed 2 reminders',
    ]);
    expect([reopenedLabel(['Plan trip'], 'task'), reopenedLabel(['a', 'b'], 'task')]).toEqual([
      'Reopened “Plan trip”',
      'Reopened 2 tasks',
    ]);
    expect([doneWord('reminder'), reopenWord('reminder'), doneWord('task'), reopenWord('task')]).toEqual([
      'dismissed',
      'undismiss',
      'done',
      'reopen',
    ]);
    expect([undoCompletionTitle('reminder'), undoCompletionTitle('task')]).toEqual([
      'Undo dismissal',
      'Undo completion',
    ]);
  });

  it('[UI-122] [TREE-11] a reminder with open subtasks is dismissed, its subtasks completed', () => {
    const party = { id: 'a', title: 'Party', kind: 'reminder' as const };
    expect(completeSubtasksQuestion({ tasks: [party], openSubtasks: ['b', 'c'] })).toEqual({
      title: 'Complete subtasks?',
      message: 'Dismiss “Party” and complete its 2 open subtasks?',
      all: 'Complete all',
      only: 'Only this one',
    });
    expect(completeSubtasksQuestion({ tasks: [party, { ...party, id: 'z' }], openSubtasks: ['b'] }).message).toBe(
      'Dismiss 2 reminders and complete their 1 open subtask?',
    );
    // a task among them: a task's words (decision 11)
    expect(
      completeSubtasksQuestion({ tasks: [party, { id: 'z', title: 'z', kind: 'task' }], openSubtasks: ['b'] }).message,
    ).toBe('Complete 2 tasks and their 1 open subtask?');
  });

  it('[CMD-63] the toggle names what it makes', () => {
    expect([kindTitle('reminder'), kindTitle('task')]).toEqual(['Make reminder', 'Make task']);
  });
});
