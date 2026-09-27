import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { MutationOp, Row } from './adapter';
import { SCHEMA } from './schema';
import { createSqliteAdapter, idFromString, type SqliteAdapter } from './sqlite-adapter';
import { tasksViewCtes, type PropertyColumn } from './tasks-view';

let s: SqliteAdapter;
beforeEach(() => {
  s = createSqliteAdapter({ now: () => '2026-09-27T10:00:00.000Z' });
});
afterEach(() => s.close());

const task = (id: string, values: Row = {}): MutationOp => ({
  type: 'insert', table: 'task', values: { id, title: id, status: 'open', order_key: 'a0', parent_id: null, ...values },
});
const PRIORITY: PropertyColumn = { id: 'prop-priority', key: 'priority', type: 'select', options: [{ id: 'p1' }, { id: 'p2' }] };
const CONTEXT: PropertyColumn = { id: 'prop-context', key: 'context', type: 'multi_select', options: [{ id: 'laptop' }] };
const view = (props: PropertyColumn[] = [], where = '1') =>
  s.query({ sql: `WITH RECURSIVE ${tasksViewCtes(props)} SELECT * FROM tasks_v WHERE ${where} ORDER BY id`, params: [] });

describe('SQLite adapter', () => {
  it('[SYNC-02] applies all ops of a mutation in one transaction', async () => {
    await s.mutate([task('a')]);
    await expect(s.mutate([task('b'), { type: 'update', table: 'task', id: 'missing', values: { title: 'x' } }])).rejects.toThrow(/No task row/);
    expect((await view()).map((r) => r.id)).toEqual(['a']);
    await expect(s.mutate([task('c'), task('a')])).rejects.toThrow(/UNIQUE/);
    expect((await view()).map((r) => r.id)).toEqual(['a']);
  });

  it('[SYNC-03] a live query re-runs and notifies when its data changes', async () => {
    const seen: string[][] = [];
    const q = { sql: 'SELECT id FROM task WHERE status = ? ORDER BY id', params: ['open'] };
    const stop = s.subscribe<{ id: string }>(q, (rows) => seen.push(rows.map((r) => r.id)));
    await Promise.resolve();
    await s.mutate([task('a')]);
    await s.mutate([task('b', { status: 'done' })]); // doesn't change the result: no notification
    await s.mutate([{ type: 'update', table: 'task', id: 'b', values: { status: 'open' } }]);
    stop();
    await s.mutate([task('c')]);
    expect(seen).toEqual([[], ['a'], ['a', 'b']]);
  });

  it('upsert inserts a missing row and updates an existing one', async () => {
    await s.mutate([{ type: 'upsert', table: 'task_tag', id: 'x', values: { task_id: 'a', tag: 'work' } }]);
    await s.mutate([{ type: 'upsert', table: 'task_tag', id: 'x', values: { isDeleted: 1 } }]);
    expect(await s.query({ sql: 'SELECT id, tag, isDeleted FROM task_tag', params: [] })).toEqual([{ id: 'x', tag: 'work', isDeleted: 1 }]);
  });

  it('generates ids in Evolu’s format', () => {
    expect(s.createId()).toMatch(/^[A-Za-z0-9_-]{22}$/);
    expect(idFromString('task_tag:a:work')).toBe(idFromString('task_tag:a:work'));
    expect(idFromString('external-user-123')).toMatch(/^[A-Za-z0-9_-]{22}$/);
  });
});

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

describe('tasks_v', () => {
  it('[DATA-04] excludes soft-deleted rows everywhere', async () => {
    await s.mutate([task('a'), task('b', { parent_id: 'a' }), task('gone', { parent_id: 'a' })]);
    await s.mutate([{ type: 'update', table: 'task', id: 'gone', values: { isDeleted: 1 } }]);
    await s.mutate([{ type: 'insert', table: 'task_tag', values: { task_id: 'a', tag: 'old', isDeleted: 1 } }]);
    const rows = await view();
    expect(rows.map((r) => r.id)).toEqual(['a', 'b']);
    expect(rows.find((r) => r.id === 'a')).toMatchObject({ child_count: 1, tags: '[]' });
  });

  it('[DATA-14] exposes every task column with spec names, plus tags as a sorted JSON array', async () => {
    await s.mutate([task('a', { do_date: '2026-09-27', created_by: 'mac-studio' })]);
    await s.mutate(['work', 'calls'].map((tag) => ({ type: 'insert', table: 'task_tag', values: { task_id: 'a', tag } }) as MutationOp));
    const [row] = await view();
    for (const column of Object.keys(SCHEMA.task)) expect(row).toHaveProperty(column);
    expect(row).toMatchObject({ id: 'a', do_date: '2026-09-27', created_by: 'mac-studio', created_at: '2026-09-27T10:00:00.000Z', tags: '["calls","work"]' });
  });

  it('[DATA-15] exposes one typed column per property, with a rank for selects', async () => {
    await s.mutate([task('a'), task('b')]);
    await s.mutate([
      { type: 'insert', table: 'task_prop', values: { task_id: 'a', property_id: 'prop-priority', value: '"p2"' } },
      { type: 'insert', table: 'task_prop', values: { task_id: 'a', property_id: 'prop-context', value: '["laptop"]' } },
      { type: 'insert', table: 'task_prop', values: { task_id: 'b', property_id: 'prop-priority', value: '"p1"', isDeleted: 1 } },
    ]);
    const rows = await view([PRIORITY, CONTEXT]);
    expect(rows).toMatchObject([
      { id: 'a', priority: 'p2', priority__rank: 1, context: '["laptop"]' },
      { id: 'b', priority: null, priority__rank: null, context: null },
    ]);
  });

  it('[DATA-16] computes depth, root, ancestors and child counts', async () => {
    await s.mutate([task('r'), task('c1', { parent_id: 'r' }), task('c2', { parent_id: 'r', status: 'done' }), task('g', { parent_id: 'c1' })]);
    const rows = Object.fromEntries((await view()).map((r) => [r.id, r]));
    expect(rows.r).toMatchObject({ depth: 0, root_id: 'r', ancestor_ids: '[]', child_count: 2, open_child_count: 1, is_leaf: 0 });
    expect(rows.c1).toMatchObject({ depth: 1, root_id: 'r', ancestor_ids: '["r"]', child_count: 1 });
    expect(rows.g).toMatchObject({ depth: 2, root_id: 'r', ancestor_ids: '["c1","r"]', child_count: 0, is_leaf: 1 });
  });

  it('[TREE-08] a parent cycle neither loops nor errors; its members have no depth', async () => {
    await s.mutate([task('x', { parent_id: 'y' }), task('y', { parent_id: 'x' }), task('z', { parent_id: 'x' }), task('ok')]);
    const rows = Object.fromEntries((await view()).map((r) => [r.id, r]));
    expect(Object.keys(rows).sort()).toEqual(['ok', 'x', 'y', 'z']);
    expect(rows.x).toMatchObject({ depth: null, root_id: null, ancestor_ids: null });
    expect(rows.z).toMatchObject({ depth: null }); // below a cycle, so unreachable from a root too
    expect(rows.ok).toMatchObject({ depth: 0 });
  });

  it('treats a task whose parent was deleted as top level', async () => {
    await s.mutate([task('p'), task('c', { parent_id: 'p' })]);
    await s.mutate([{ type: 'update', table: 'task', id: 'p', values: { isDeleted: 1 } }]);
    expect(await view()).toMatchObject([{ id: 'c', depth: 0, root_id: 'c' }]);
  });
});

describe('replica simulation', () => {
  it('merges per column, latest timestamp wins, and both replicas converge', async () => {
    let t = 0;
    const clock = () => new Date(Date.UTC(2026, 8, 27, 10, 0, t++)).toISOString();
    const a = createSqliteAdapter({ now: clock, nodeId: 'a' });
    const b = createSqliteAdapter({ now: clock, nodeId: 'b' });
    await a.mutate([task('x', { title: 'X' })]);
    await b.importChanges(a.exportChanges());
    // Concurrent edits to different columns of the same row both survive; same column: later wins.
    await a.mutate([{ type: 'update', table: 'task', id: 'x', values: { do_date: '2026-09-28', title: 'from a' } }]);
    await b.mutate([{ type: 'update', table: 'task', id: 'x', values: { deadline: '2026-10-01', title: 'from b' } }]);
    await b.importChanges(a.exportChanges());
    await a.importChanges(b.exportChanges());
    const cols = 'SELECT title, do_date, deadline FROM task WHERE id = ?';
    const expected = { title: 'from b', do_date: '2026-09-28', deadline: '2026-10-01' };
    expect(await a.query({ sql: cols, params: ['x'] })).toEqual([expected]);
    expect(await b.query({ sql: cols, params: ['x'] })).toEqual([expected]);
    expect((await a.columnHistory('task', 'x', 'title')).map((c) => c.value)).toEqual(['from b', 'from a', 'X']);
    a.close();
    b.close();
  });
});
