import { SCHEMA } from '@cinnabar/storage';
import type { TableName } from '@cinnabar/storage/adapter';
import { describe, expect, it } from 'vitest';
import {
  copiedValues,
  hasTrash,
  isSigned,
  newerColumns,
  SYNCED_TABLES,
  TASK_ROW_TABLES,
  type TaskRowTable,
} from './tables';
import { createTestCore } from './testing';

describe('the table catalogue (R-58)', () => {
  const tables = Object.keys(SCHEMA) as TableName[];

  it('[EXP-01] lists every synced table once, so an export leaves none out', () => {
    expect([...SYNCED_TABLES].sort()).toEqual([...tables].sort());
    expect(new Set(SYNCED_TABLES).size).toBe(SYNCED_TABLES.length);
  });

  it('[DATA-09] [DATA-37] says what the storage’s schema has: signed exactly where a row carries updated_by, a Trash exactly where it has purged_at', () => {
    for (const table of tables) {
      expect(isSigned(table), table).toBe('updated_by' in SCHEMA[table]);
      expect(hasTrash(table), table).toBe('purged_at' in SCHEMA[table]);
    }
  });

  it('[DATA-57] names as a task’s own rows exactly the tables whose rows carry task_id, so a done copy leaves none out', () => {
    expect([...TASK_ROW_TABLES].sort()).toEqual(tables.filter((t) => 'task_id' in SCHEMA[t]).sort());
    const named: Record<TaskRowTable, true> = { task_tag: true, task_prop: true, task_option: true }; // the type's names, each once
    expect(Object.keys(named).sort()).toEqual([...TASK_ROW_TABLES].sort());
  });
});

describe('a whole row carried into a write ([DATA-23])', () => {
  const { storage } = createTestCore();
  const stored = { id: 't1', title: 'Water plants', createdAt: '2026-09-27T09:00:00.000Z', isDeleted: null };

  it('[DATA-23] keeps the columns this version knows, without the id and the storage’s own', () => {
    expect(copiedValues(storage, 'task', stored)).toEqual({ title: 'Water plants', isDeleted: null });
    expect(newerColumns(storage, 'task', stored)).toEqual([]);
  });

  it('[DATA-23] leaves out a column this version doesn’t know where it holds null', () => {
    const row = { ...stored, flavour: null };
    expect(copiedValues(storage, 'task', row)).toEqual({ title: 'Water plants', isDeleted: null });
    expect(newerColumns(storage, 'task', row)).toEqual([]);
  });

  it('[DATA-23] refuses, in words, a column this version doesn’t know holding a value: newer data, never dropped', () => {
    const row = { ...stored, flavour: 'mint', colour: null };
    expect(newerColumns(storage, 'task', row)).toEqual(['task.flavour']);
    expect(() => copiedValues(storage, 'task_tag', { id: 'g', tag: 'x', flavour: 0 })).toThrow(
      'This task holds data from a newer version of Cinnabar (fields this version doesn’t know: task_tag.flavour). Update the app, then try again.',
    );
  });
});
