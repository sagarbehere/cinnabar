import { describe, expect, it } from 'vitest';
import { branchNoticeText, branchStatusText } from './view-branch';

describe('a view that follows one task', () => {
  it('[VIEW-17] says the task is done, in the Trash, or deleted forever', () => {
    expect(branchStatusText({ state: 'done', title: 'Plan trip', kind: 'task' })).toBe('“Plan trip” is done');
    expect(branchStatusText({ state: 'trash', title: 'Plan trip', kind: 'task' })).toBe('“Plan trip” is in the Trash');
    expect(branchStatusText({ state: 'gone', title: 'Plan trip', kind: 'task' })).toBe(
      'The task this view showed was deleted forever',
    );
  });

  it('[VIEW-17] the notice above the list is the sentence, ended', () => {
    expect(branchNoticeText({ state: 'done', title: 'Plan trip', kind: 'task' })).toBe('“Plan trip” is done.');
    expect(branchNoticeText({ state: 'trash', title: 'Plan trip', kind: 'task' })).toBe('“Plan trip” is in the Trash.');
    expect(branchNoticeText({ state: 'gone', title: 'Plan trip', kind: 'task' })).toBe(
      'The task this view showed was deleted forever.',
    );
  });

  it('[VIEW-17] [UI-122] a reminder the view follows is dismissed, not done', () => {
    expect(branchStatusText({ state: 'done', title: 'Dentist', kind: 'reminder' })).toBe('“Dentist” is dismissed');
    expect(branchNoticeText({ state: 'trash', title: 'Dentist', kind: 'reminder' })).toBe('“Dentist” is in the Trash.');
  });
});
