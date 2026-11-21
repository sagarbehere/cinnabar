import { describe, expect, it } from 'vitest';
import { deleteTagTitle, tagUsageText } from './tags';
import { trashCountText, trashSubtasksText } from './trash';
import { discardChangesQuestion } from './view-words';

// What the Trash, Settings → Tags and the view editor say (R-13).

describe('the screens’ counts and questions', () => {
  it('[UI-63] the Trash: how many rows it holds, and a branch’s subtasks', () => {
    expect(trashCountText(1)).toBe('1 item');
    expect(trashCountText(3)).toBe('3 items');
    expect(trashSubtasksText(1)).toBe('and 1 subtask');
    expect(trashSubtasksText(4)).toBe('and 4 subtasks');
    expect(trashSubtasksText(0)).toBe('');
  });

  it('[UI-65] a tag: how many tasks have it and how many of those are done; deleting it from them', () => {
    expect(tagUsageText({ tasks: 5, done: 2 })).toBe('5 tasks, 2 of them done');
    expect(tagUsageText({ tasks: 1, done: 0 })).toBe('1 task');
    expect(deleteTagTitle('work', 1)).toBe('Delete #work from 1 task');
  });

  it('[UI-67] leaving the view editor with changes unsaved asks first', () => {
    expect(discardChangesQuestion('Today')).toEqual({
      title: 'Unsaved changes',
      message: 'Discard your changes to “Today”?',
      discard: 'Discard',
      stay: 'Keep editing',
    });
    expect(discardChangesQuestion(null).message).toBe('Discard this new view?');
  });
});
