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
    expect(paneText({ name: 'Priority' })).toEqual({ row: 'Priority', title: 'Priority', empty: 'Add priority', mixed: 'Mixed' });
  });

  it('[PROP-17] Settings → Properties lists the built-ins with their type, and the inheritable ones by field', () => {
    expect(builtinPropertyRows()).toEqual([
      { name: 'Title', type: 'text' }, { name: 'Notes', type: 'long text' }, { name: 'Status', type: 'open / done' },
      { name: 'Do date', type: 'date', field: 'do_date' }, { name: 'Due date', type: 'date', field: 'due_date' },
      { name: 'Deadline', type: 'date', field: 'deadline' }, { name: 'Tags', type: 'tags' },
      { name: 'Inbox', type: 'yes / no', field: 'inbox' }, { name: 'Someday', type: 'yes / no', field: 'someday' },
    ]);
  });

  it('[PROP-20] [PROP-21] the picker offers "Set to …" only for text that reads as a value of the type', () => {
    expect(typedValueItems({ type: 'duration', options: [] }, '1 hour 30 minutes')).toEqual([{ value: 'set:1 hour 30 minutes', label: 'Set to 1h 30m' }]);
    expect(typedValueItems({ type: 'duration', options: [] }, 'soon')).toEqual([{ value: 'invalid', label: 'Not a duration', hint: '15m, 1h 30m…', disabled: true }]);
    expect(typedValueItems({ type: 'number', options: [] }, 'abc')).toEqual([{ value: 'invalid', label: 'Not a number', disabled: true }]);
    expect(typedValueItems({ type: 'number', options: [] }, '3.5')).toEqual([{ value: 'set:3.5', label: 'Set to “3.5”' }]);
    expect(typedValueItems({ type: 'text', options: [] }, '  ')).toEqual([]);
  });
});
