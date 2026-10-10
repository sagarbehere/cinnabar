import { describe, expect, it } from 'vitest';
import { dropChangesText, toastFor, type ToastWords } from './toasts';

// The toast a command's events call for (ADR 061).

const words: ToastWords = { formatDate: (d) => `<${d}>`, titleOf: () => 'Todo app', labelOf: (field, v) => (field === 'priority' && v === 'o1' ? 'P1' : undefined) };
const drop = (outcomes: ('changed' | 'already' | 'failed')[], message?: string) => ({
  type: 'drop' as const, viewName: 'Today',
  results: outcomes.map((outcome, i) => ({ taskId: `t${i}`, outcome, changes: outcome === 'changed' ? [{ field: 'do_date', action: 'set' as const, value: '2026-09-27' }] : [], ...(message ? { message } : {}) })),
});

describe('the toast for a command (ADR 061)', () => {
  it('[DROP-09] a drop lists what changed, dates as the caller shows them, titles and option labels by name', () => {
    expect(dropChangesText([
      { field: 'do_date', action: 'set', value: '2026-09-28' },
      { field: 'deadline', action: 'set', value: '2026-10-04' },
      { field: 'tags', action: 'remove', value: 'someday' },
      { field: 'parent_id', action: 'set', value: 'p' },
      { field: 'priority', action: 'set', value: 'o1' },
      { field: 'status', action: 'set', value: 'open' },
    ], words)).toBe('do → <2026-09-28> · deadline → <2026-10-04> · −#someday · moved under Todo app · priority → P1 · status → open');
  });

  it('[DROP-09] one task changed: what changed, with Undo; several: how many moved; none: why not, without Undo', () => {
    const label = { type: 'undoable' as const, label: 'Move to Today' };
    expect(toastFor([label, drop(['changed'])], words)).toEqual({ message: 'do → <2026-09-27>', undo: true });
    expect(toastFor([label, drop(['changed', 'changed', 'already'])], words)).toEqual({ message: '2 tasks moved to Today', undo: true });
    expect(toastFor([drop(['already'])], words)).toEqual({ message: 'Already in Today', undo: false });
    expect(toastFor([drop(['failed'], 'Today can’t hold it')], words)).toEqual({ message: 'Today can’t hold it', undo: false });
  });

  it('[CMD-20] [CMD-30] a new task: its note if it has one, else the undo label naming it; whichever event came first', () => {
    const label = { type: 'undoable' as const, label: 'New task “Buy milk”' };
    const note = { type: 'created' as const, id: 'a', note: 'Added to Inbox: Done can’t hold new tasks' };
    expect(toastFor([label, note], words)).toEqual({ message: note.note, undo: true });
    expect(toastFor([note, label], words)).toEqual({ message: note.note, undo: true });
    expect(toastFor([label, { type: 'created', id: 'a' }], words)).toEqual({ message: 'New task “Buy milk”', undo: true });
  });

  it('[EXP-01] [EXP-06] export and import say what happened, without Undo; a command with no events has no toast', () => {
    expect(toastFor([{ type: 'export', file: {} as never }], words)).toEqual({ message: 'Exported all data', undo: false });
    expect(toastFor([{ type: 'imported', mode: 'empty', inserted: 3, updated: 0, skipped: 0, counts: { tasks: 3, views: 0, properties: 0 } }], words))
      .toEqual({ message: 'Imported 3 tasks', undo: false });
    expect(toastFor([], words)).toBeNull();
  });
});
