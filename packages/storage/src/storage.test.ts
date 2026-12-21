import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { checkMutation, LOCAL_SCHEMA, SCHEMA, STORAGE_FACTS } from './schema';

/** Every table's columns, synced and local: both append-only ([DATA-23]). */
const ALL_TABLES: Readonly<Record<string, Readonly<Record<string, string>>>> = { ...SCHEMA, ...LOCAL_SCHEMA };

// [SYNC-03] onChange, atomicity, upserts and ids: the contract on both adapters (contract.test.ts).
// The tasks_v projection is core's, with its tests (ADR 059).

describe('schema', () => {
  it('[DATA-01] stores no derived data', () => {
    const derived = [
      'depth',
      'ancestors',
      'ancestor_ids',
      'root_id',
      'child_count',
      'open_child_count',
      'is_leaf',
      'tags',
      'props',
    ];
    for (const [table, columns] of Object.entries(SCHEMA)) {
      for (const d of derived) expect(Object.keys(columns), `${table}.${d}`).not.toContain(d);
    }
  });

  it('[DATA-23] is append-only, synced and local tables alike: no table or column is removed, renamed or retyped', () => {
    const file = new URL('./schema.snapshot.json', import.meta.url);
    const snapshot = JSON.parse(readFileSync(file, 'utf8')) as Record<string, Record<string, string>>;
    for (const [table, columns] of Object.entries(snapshot)) {
      expect(ALL_TABLES, `table ${table} was removed or renamed`).toHaveProperty(table);
      for (const [column, type] of Object.entries(columns)) {
        expect(ALL_TABLES[table]?.[column], `${table}.${column}`).toBe(type);
      }
    }
    // Additions are allowed, but must be recorded deliberately so they become permanent too.
    const added = Object.entries(ALL_TABLES).flatMap(([table, columns]) =>
      Object.keys(columns)
        .filter((c) => snapshot[table]?.[c] === undefined)
        .map((c) => `${table}.${c}`),
    );
    expect(added, 'new columns: run `npm run schema:snapshot` and commit the snapshot').toEqual([]);
  });

  it('[DATA-23] knows exactly the columns a write may name: the schema’s, and a row’s id and deletion', () => {
    for (const [table, columns] of Object.entries(SCHEMA) as [keyof typeof SCHEMA, Record<string, string>][]) {
      for (const column of [...Object.keys(columns), 'id', 'isDeleted'])
        expect(STORAGE_FACTS.isKnown(table, column), `${table}.${column}`).toBe(true);
      for (const column of ['flavour', ...STORAGE_FACTS.columns.managed])
        expect(STORAGE_FACTS.isKnown(table, column), `${table}.${column}`).toBe(false);
    }
    expect(() =>
      checkMutation([{ type: 'upsert', table: 'task', id: 't', values: { title: 'a', flavour: null } }]),
    ).toThrow('task.flavour');
  });
});
