import { describe, expect, it } from 'vitest';
import { builtinPropertyRows, paneText, typedValueItems } from './fields';

// ADR 068 (Q12): the panes and Settings name built-in fields from the catalogue.

describe('pane and Settings names (ADR 068)', () => {
  it('[UI-05] a pane row shows the short label; its tooltip the label; an empty value "Add <label>"', () => {
    expect(paneText('due_date')).toEqual({ row: 'Due', title: 'Due date', empty: 'Add due date', mixed: 'Mixed' });
    expect(paneText('do_date')).toEqual({ row: 'Do date', title: 'Do date', empty: 'Add do date', mixed: 'Mixed' });
    expect(paneText('deadline')).toEqual({ row: 'Deadline', title: 'Deadline', empty: 'Add deadline', mixed: 'Mixed' });
    expect(paneText('tags')).toEqual({ row: 'Tags', title: 'Tags', empty: 'Add tags', mixed: 'Mixed' });
  });

  it('[UI-51] a property\'s row by its name: "Add priority" when empty, "Mixed" when several tasks differ', () => {
    expect(paneText({ name: 'Priority' })).toEqual({
      row: 'Priority',
      title: 'Priority',
      empty: 'Add priority',
      mixed: 'Mixed',
    });
  });

  it('[PROP-04] [PROP-17] [PROP-13] [CMD-37] Settings → Properties lists the built-ins with their type, filter key and quick-entry marker, the inheritable ones by field, and the chip-able (ADR 190, ADR 201, ADR 206)', () => {
    expect(builtinPropertyRows()).toEqual([
      { id: 'title', name: 'Title', typeText: 'text', key: 'title' },
      { id: 'notes', name: 'Notes', typeText: 'long text', key: 'notes', chip: 'notes' },
      { id: 'status', name: 'Status', typeText: 'open / done', key: 'status' },
      { id: 'kind', name: 'Kind', typeText: 'task / reminder', key: 'kind' }, // [DATA-69] no marker (ADR 260 decision 8)
      { id: 'do_date', name: 'Do date', typeText: 'date', key: 'do', marker: '/do', field: 'do_date', chip: 'do_date' },
      {
        id: 'due_date',
        name: 'Due date',
        typeText: 'date',
        key: 'due',
        marker: '/due',
        field: 'due_date',
        chip: 'due_date',
      },
      {
        id: 'deadline',
        name: 'Deadline',
        typeText: 'date',
        key: 'deadline',
        marker: '/deadline',
        field: 'deadline',
        chip: 'deadline',
      },
      { id: 'tags', name: 'Tags', typeText: 'tags', key: 'tags', marker: '/tag' },
      { id: 'inbox', name: 'Inbox', typeText: 'yes / no', key: 'inbox', marker: '/inbox', field: 'inbox' },
      { id: 'someday', name: 'Someday', typeText: 'yes / no', key: 'someday', marker: '/someday', field: 'someday' },
      { id: 'repeats', name: 'Repeats', typeText: 'yes / no', key: 'repeats', marker: '/repeat', chip: 'repeats' }, // [FILT-24] read-only, not inheritable
    ]);
  });

  it('[PROP-20] [PROP-21] the picker offers "Set to …" only for text that reads as a value of the type', () => {
    expect(typedValueItems({ type: 'duration', options: [] }, '1 hour 30 minutes')).toEqual([
      { pick: { kind: 'set', text: '1 hour 30 minutes' }, label: 'Set to 1h 30m' },
    ]);
    expect(typedValueItems({ type: 'duration', options: [] }, 'soon')).toEqual([
      { note: true, label: 'Not a duration', hint: '15m, 1h 30m…' },
    ]);
    expect(typedValueItems({ type: 'number', options: [] }, 'abc')).toEqual([{ note: true, label: 'Not a number' }]);
    expect(typedValueItems({ type: 'number', options: [] }, '3.5')).toEqual([
      { pick: { kind: 'set', text: '3.5' }, label: 'Set to “3.5”' },
    ]);
    expect(typedValueItems({ type: 'text', options: [] }, '  ')).toEqual([]);
  });
});
