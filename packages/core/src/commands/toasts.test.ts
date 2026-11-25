import { describe, expect, it } from 'vitest';
import { dropChangesText } from './change-words';
import { dropPreviewText, toastFor, type ToastWords } from './toasts';
import { builtinName } from '@cinnabar/filter';
import { FIXTURE_TODAY } from '@cinnabar/filter/testing';

// The toast a command's events call for (ADR 061).

const words: ToastWords = {
  clock: { today: () => FIXTURE_TODAY },
  titleOf: () => 'Todo app',
  valueText: (field, v) => (field === 'priority' && v === 'o1' ? 'P1' : undefined),
  nameOf: (f) => (f === 'priority' ? 'Priority' : builtinName(f)),
  keyOf: () => undefined,
};
const drop = (outcomes: ('changed' | 'already' | 'failed')[], message?: string) => ({
  type: 'drop' as const,
  viewName: 'Today',
  results: outcomes.map((outcome, i) => ({
    taskId: `t${i}`,
    outcome,
    changes: outcome === 'changed' ? [{ field: 'do_date', action: 'set' as const, value: FIXTURE_TODAY }] : [],
    ...(message ? { message } : {}),
  })),
});

describe('the toast for a command (ADR 061)', () => {
  it('[DROP-09] [CMD-30] a drop lists what changed, dates as the caller shows them, titles (quoted, B-109) and option labels by name', () => {
    expect(
      dropChangesText(
        [
          { field: 'do_date', action: 'set', value: '2026-09-28' },
          { field: 'deadline', action: 'set', value: '2026-10-04' },
          { field: 'tags', action: 'remove', value: 'someday' },
          { field: 'parent_id', action: 'set', value: 'p' },
          { field: 'priority', action: 'set', value: 'o1' },
          { field: 'status', action: 'set', value: 'open' },
        ],
        words,
      ),
    ).toBe(
      'Status → open · Do date → Mon 28 Sep · Deadline → Sun 4 Oct · −#someday · Priority → P1 · moved under “Todo app”', // ADR 229: the catalogue's order, properties, the place last
    );
    expect(
      dropChangesText([{ field: 'parent_id', action: 'set', value: 'gone' }], { ...words, titleOf: () => undefined }),
    ).toBe('moved under a task'); // no title: words, unquoted (review F1 of bab4cd5)
  });

  it('[DROP-09] changed: the step’s label, its undo’s words too (ADR 229); without one, what changed or how many moved; none: why not, without Undo', () => {
    const label = { type: 'undoable' as const, label: '2 tasks: Do date → Sun 27 Sep' };
    expect(toastFor([label, drop(['changed', 'changed', 'already'])], words)).toEqual({
      message: '2 tasks: Do date → Sun 27 Sep',
      undo: true,
    });
    expect(toastFor([drop(['changed'])], words)).toEqual({ message: `Do date → Sun 27 Sep`, undo: true });
    expect(toastFor([drop(['changed', 'changed'])], words)).toEqual({ message: '2 tasks moved to Today', undo: true });
    expect(toastFor([drop(['already'])], words)).toEqual({ message: 'Already in Today', undo: false });
    expect(toastFor([drop(['failed'], 'Today can’t hold it')], words)).toEqual({
      message: 'Today can’t hold it',
      undo: false,
    });
  });

  it('[CMD-20] [CMD-30] a new task: its note if it has one, else the undo label naming it; whichever event came first', () => {
    const label = { type: 'undoable' as const, label: 'New task “Buy milk”' };
    const note = {
      type: 'created' as const,
      kind: 'task' as const,
      id: 'a',
      note: 'Added to Inbox: Done can’t hold new tasks',
    };
    expect(toastFor([label, note], words)).toEqual({ message: note.note, undo: true });
    expect(toastFor([note, label], words)).toEqual({ message: note.note, undo: true });
    expect(toastFor([label, { type: 'created', kind: 'task', id: 'a' }], words)).toEqual({
      message: 'New task “Buy milk”',
      undo: true,
    });
  });

  it('[EXP-01] [EXP-06] [UI-91] import says what happened, without Undo; an export says nothing until its file is saved (the app’s); a command with no events has no toast', () => {
    expect(toastFor([{ type: 'export', file: {} as never }], words)).toBeNull();
    expect(
      toastFor(
        [
          {
            type: 'imported',
            mode: 'empty',
            inserted: 3,
            updated: 0,
            skipped: 0,
            renamed: [],
            counts: { tasks: 3, views: 0, properties: 0 },
          },
        ],
        words,
      ),
    ).toEqual({ message: 'Imported 3 tasks', undo: false });
    expect(toastFor([], words)).toBeNull();
  });
});

describe('undo that kept what changed since ([CMD-46], ADR 080)', () => {
  const kept = (o: { step?: 'undo' | 'redo'; applied?: boolean; tasks?: number; other?: boolean }) => ({
    type: 'kept' as const,
    step: o.step ?? 'undo',
    label: 'Set due date',
    applied: o.applied ?? true,
    tasks: o.tasks ?? 1,
    other: o.other ?? false,
  });

  it('[CMD-46] some kept: what was undone, except how many tasks changed since; none put back: that it can’t; never with Undo', () => {
    expect(toastFor([kept({})], words)).toEqual({
      message: 'Set due date: undone, except 1 task that changed since.',
      undo: false,
    });
    expect(toastFor([kept({ tasks: 2 })], words)?.message).toBe(
      'Set due date: undone, except 2 tasks that changed since.',
    );
    expect(toastFor([kept({ tasks: 0, other: true })], words)?.message).toBe(
      'Set due date: undone, except what changed since.',
    );
    expect(toastFor([kept({ applied: false })], words)?.message).toBe(
      'Set due date: can’t be undone, it changed since.',
    );
    expect(toastFor([kept({ step: 'redo' })], words)?.message).toBe(
      'Set due date: redone, except 1 task that changed since.',
    );
    expect(toastFor([kept({ step: 'redo', applied: false })], words)?.message).toBe(
      'Set due date: can’t be redone, it changed since.',
    );
  });
});

describe('what a drag shows over a view', () => {
  const changes = [{ field: 'do_date', action: 'set' as const, value: FIXTURE_TODAY }];
  it('[DROP-05] a task the view already matches: nothing changes', () => {
    expect(dropPreviewText({ ok: true, alreadyMatches: true, changes: [] }, 'Today', 1, words)).toBe(
      'Already in Today: nothing changes.',
    );
  });
  it('[DROP-09] what would change, for each task when several are dragged', () => {
    expect(dropPreviewText({ ok: true, alreadyMatches: false, changes }, 'Today', 1, words)).toBe(
      `Do date → Sun 27 Sep`,
    );
    expect(dropPreviewText({ ok: true, alreadyMatches: false, changes }, 'Today', 3, words)).toBe(
      `Do date → Sun 27 Sep (for each of 3 tasks)`,
    );
  });
});
