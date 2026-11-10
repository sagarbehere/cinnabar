import { SCHEMA } from '@cinnabar/storage';
import type { TableName } from '@cinnabar/storage/adapter';
import { describe, expect, it } from 'vitest';
import { hasTrash, isSigned, SYNCED_TABLES, TASK_ROW_TABLES, type TaskRowTable } from './tables';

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
