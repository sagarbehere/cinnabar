import { describe, expect, it } from 'vitest';
import { builtinPropertyRows, paneText } from './fields';

// ADR 068 (Q12): the panes and Settings name built-in fields from the catalogue.

describe('pane and Settings names (ADR 068)', () => {
  it('[UI-05] a pane row shows the short label; its tooltip the label; an empty value "Add <label>"', () => {
    expect(paneText('due_date')).toEqual({ row: 'Due', title: 'Due date', empty: 'Add due date' });
    expect(paneText('do_date')).toEqual({ row: 'Do date', title: 'Do date', empty: 'Add do date' });
    expect(paneText('deadline')).toEqual({ row: 'Deadline', title: 'Deadline', empty: 'Add deadline' });
    expect(paneText('tags')).toEqual({ row: 'Tags', title: 'Tags', empty: 'Add tags' });
  });

  it('[PROP-17] Settings → Properties lists the built-ins with their type, and the inheritable ones by field', () => {
    expect(builtinPropertyRows()).toEqual([
      { name: 'Title', type: 'text' }, { name: 'Notes', type: 'long text' }, { name: 'Status', type: 'open / done' },
      { name: 'Do date', type: 'date', field: 'do_date' }, { name: 'Due date', type: 'date', field: 'due_date' },
      { name: 'Deadline', type: 'date', field: 'deadline' }, { name: 'Tags', type: 'tags' },
      { name: 'Inbox', type: 'yes / no', field: 'inbox' }, { name: 'Someday', type: 'yes / no', field: 'someday' },
    ]);
  });
});
