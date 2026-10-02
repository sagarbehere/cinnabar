import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { MutationOp, Row } from './adapter';
import { SCHEMA } from './schema';
import { createSqliteAdapter } from './sqlite-adapter';

const task = (id: string, values: Row = {}): MutationOp => ({
  type: 'insert', table: 'task', values: { id, title: id, status: 'open', order_key: 'a0', parent_id: null, ...values },
});

// [SYNC-03] onChange, atomicity, upserts and ids: the contract on both adapters (contract.test.ts).
// The tasks_v projection is core's, with its tests (ADR 059).

describe('schema', () => {
  it('[DATA-01] stores no derived data', () => {
    const derived = ['depth', 'ancestors', 'ancestor_ids', 'root_id', 'child_count', 'open_child_count', 'is_leaf', 'tags', 'props'];
    for (const [table, columns] of Object.entries(SCHEMA)) {
      for (const d of derived) expect(Object.keys(columns), `${table}.${d}`).not.toContain(d);
    }
  });

  it('[DATA-23] is append-only: no table or column is removed, renamed or retyped', () => {
    const file = new URL('./schema.snapshot.json', import.meta.url);
    const snapshot = JSON.parse(readFileSync(file, 'utf8')) as Record<string, Record<string, string>>;
    for (const [table, columns] of Object.entries(snapshot)) {
      expect(SCHEMA, `table ${table} was removed or renamed`).toHaveProperty(table);
      for (const [column, type] of Object.entries(columns)) {
        expect(SCHEMA[table as keyof typeof SCHEMA][column], `${table}.${column}`).toBe(type);
      }
    }
    // Additions are allowed, but must be recorded deliberately so they become permanent too.
    const added = Object.entries(SCHEMA).flatMap(([table, columns]) =>
      Object.keys(columns).filter((c) => snapshot[table]?.[c] === undefined).map((c) => `${table}.${c}`),
    );
    expect(added, 'new columns: run `npm run schema:snapshot` and commit the snapshot').toEqual([]);
  });
});

describe('column history (until R-47 replaces cycle repair, Q25)', () => {
  it('[TREE-09] keeps every value a column had, newest first', async () => {
    let t = 0;
    const a = createSqliteAdapter({ now: () => new Date(Date.UTC(2026, 8, 27, 10, 0, t++)).toISOString() });
    await a.mutate([task('x', { title: 'X' })]);
    await a.mutate([{ type: 'update', table: 'task', id: 'x', values: { title: 'from a' } }]);
    await a.mutate([{ type: 'update', table: 'task', id: 'x', values: { title: 'from b' } }]);
    expect((await a.columnHistory('task', 'x', 'title')).map((c) => c.value)).toEqual(['from b', 'from a', 'X']);
    a.close();
  });
});
