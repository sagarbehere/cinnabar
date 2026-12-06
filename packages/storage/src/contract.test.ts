import { describe, expect, it, onTestFinished } from 'vitest';
import {
  ChangeTooBigError,
  UnknownColumnError,
  type LocalMutation,
  type MutationOp,
  type Row,
  type StorageAdapter,
  type TableName,
} from './adapter';
import { openTestEvolu } from './testing';
import { SCHEMA } from './schema';
import { createSqliteAdapter } from './sqlite-adapter';

// ADR 049, decision 2: what core relies on from storage, on both adapters. Where they differed, the
// stand-in was changed to behave like Evolu (measured 2026-10-02), except that both refuse a column
// the schema doesn't have (the owner's choice, 2026-10-02).

/** The members a type leaves optional. */
type OptionalKeys<T> = { [K in keyof T]-?: object extends Pick<T, K> ? K : never }[keyof T];
/**
 * ADR 086: every member of the contract is required, so both adapters implement it and this suite
 * runs it on both. An optional method lets one adapter skip a behaviour the spec relies on, as
 * `columnHistory` did (only the stand-in had it, R-47). This line stops compiling if one comes back.
 */
const everyMemberRequired: [OptionalKeys<StorageAdapter>] extends [never] ? true : never = true;

it('every member of the contract is required, so both adapters have it (ADR 086)', () => {
  expect(everyMemberRequired).toBe(true);
});

const ADAPTERS: [string, () => Promise<StorageAdapter>][] = [
  ['SQLite stand-in', async () => createSqliteAdapter()],
  [
    'Evolu',
    async () => {
      const opened = await openTestEvolu('contract');
      onTestFinished(opened.dispose); // each test's database closed after it, not only at the file's end
      return opened.adapter;
    },
  ],
];

const tick = () => new Promise((r) => setTimeout(r, 5)); // so updatedAt can differ from createdAt
const read = async (a: StorageAdapter, id: string): Promise<Row | undefined> =>
  (
    await a.query({
      sql: 'SELECT title, status, notes, isDeleted, createdAt, updatedAt FROM task WHERE id = ?',
      params: [id],
    })
  )[0];
/** A new task row, as core creates one: an upsert of an id it made. */
const create = (id: string, values: Row = {}): MutationOp => ({
  type: 'upsert',
  table: 'task',
  id,
  values: { title: id, status: 'open', ...values },
});

describe.each(ADAPTERS)('storage contract: %s', (_name, open) => {
  it('an upsert of a new id stores the given columns; createdAt is set, updatedAt and isDeleted are not', async () => {
    const a = await open();
    const id = a.createId();
    await a.mutate([create(id)]);
    expect(await read(a, id)).toMatchObject({
      title: id,
      status: 'open',
      notes: null,
      isDeleted: null,
      updatedAt: null,
      createdAt: expect.any(String),
    });
  });

  it('an update writes only the given columns, keeps createdAt and sets updatedAt', async () => {
    const a = await open();
    const id = a.createId();
    await a.mutate([create(id, { notes: 'n' })]);
    const before = await read(a, id);
    await tick();
    await a.mutate([{ type: 'update', table: 'task', id, values: { title: 'renamed' } }]);
    const after = await read(a, id);
    expect(after).toMatchObject({ title: 'renamed', status: 'open', notes: 'n', createdAt: before?.createdAt });
    expect(after?.updatedAt).toEqual(expect.any(String));
    expect(String(after?.updatedAt) > String(before?.createdAt)).toBe(true);
  });

  it('an update of a row that isn’t there creates it with just those columns, created then (as sync can)', async () => {
    const a = await open();
    const id = a.createId();
    await a.mutate([{ type: 'update', table: 'task', id, values: { title: 'ghost' } }]);
    expect(await read(a, id)).toMatchObject({
      title: 'ghost',
      status: null,
      createdAt: expect.any(String),
      updatedAt: null,
    });
  });

  it('an upsert of an id that exists updates the given columns only', async () => {
    const a = await open();
    const id = a.createId();
    await a.mutate([create(id, { notes: 'n' })]);
    const created = (await read(a, id))?.createdAt;
    await tick();
    await a.mutate([{ type: 'upsert', table: 'task', id, values: { status: 'done' } }]);
    await a.mutate([{ type: 'upsert', table: 'task', id, values: { isDeleted: 1 } }]);
    const after = await read(a, id);
    expect(after).toMatchObject({ title: id, status: 'done', notes: 'n', isDeleted: 1, createdAt: created }); // Evolu 8.23.1: an upsert no longer moves createdAt
    expect(after?.updatedAt).toEqual(expect.any(String));
    expect(String(after?.updatedAt) > String(created)).toBe(true);
  });

  it('writing null clears a column', async () => {
    const a = await open();
    const id = a.createId();
    await a.mutate([create(id, { notes: 'n' })]);
    await a.mutate([{ type: 'update', table: 'task', id, values: { notes: null } }]);
    expect((await read(a, id))?.notes).toBeNull();
  });

  it('[SYNC-02] a column the schema doesn’t have is refused, and nothing of that mutation is written', async () => {
    const a = await open();
    const ok = a.createId();
    const bad = a.createId();
    await expect(
      a.mutate([create(ok), { type: 'update', table: 'task', id: bad, values: { titel: 'typo' } }]),
    ).rejects.toThrow(/Unknown column task\.titel/);
    expect(await read(a, ok)).toBeUndefined();
  });

  it('[SYNC-02] a value storage can’t hold is refused before anything is written', async () => {
    const a = await open();
    const ok = a.createId();
    for (const value of [true, Number.NaN, { x: 1 }, undefined]) {
      await expect(
        a.mutate([create(ok), { type: 'update', table: 'task', id: ok, values: { notes: value as never } }]),
      ).rejects.toThrow(/can’t store/);
    }
    expect(await read(a, ok)).toBeUndefined();
  });

  it('[SYNC-02] a change too big to sync is refused before anything is written (Evolu 8.12’s limit)', async () => {
    const a = await open();
    const ok = a.createId();
    const big = '!'.repeat(700_000); // 700,050 bytes; not a base64url character, which sync packs smaller ('x' would be 525,050)
    const refused = a.mutate([create(ok), { type: 'update', table: 'task', id: ok, values: { notes: big } }]);
    await expect(refused).rejects.toThrow(/can’t store a change of \d+ bytes/);
    await expect(refused).rejects.toMatchObject({ constructor: ChangeTooBigError, table: 'task', id: ok }); // B-17: its own class, naming the row
    expect(await read(a, ok)).toBeUndefined();
    await a.mutate([create(ok, { notes: '!'.repeat(100_000) })]); // well under it
    expect(await read(a, ok)).toMatchObject({ title: ok });
  });

  it('every column of every table, id and isDeleted can be written', async () => {
    const a = await open();
    for (const [table, columns] of Object.entries(SCHEMA) as [TableName, Record<string, unknown>][]) {
      const values = Object.fromEntries(Object.keys(columns).map((c) => [c, null]));
      await expect(
        a.mutate([{ type: 'upsert', table, id: a.createId(), values: { ...values, isDeleted: 0 } }]),
        table,
      ).resolves.toBeUndefined();
    }
  });

  it('unknown columns are reported before bad values, all of them ([EXP-08] can name them)', async () => {
    const a = await open();
    const op: MutationOp = {
      type: 'upsert',
      table: 'task',
      id: a.createId(),
      values: { colour: true as never, size: 1 },
    };
    await expect(a.mutate([op])).rejects.toMatchObject({
      name: 'UnknownColumnError',
      columns: ['task.colour', 'task.size'],
    });
  });

  it('ids are in Evolu’s format, and ids from the same string are the same on every adapter ([DATA-21], [DATA-25])', async () => {
    const a = await open();
    expect(a.createId()).toMatch(/^[A-Za-z0-9_-]{22}$/);
    expect(a.idFromString('task_tag:a:work')).toBe(createSqliteAdapter().idFromString('task_tag:a:work'));
  });

  it('[SYNC-03] every write fires onChange, before mutate resolves; a write of nothing doesn’t; unsubscribing stops it (ADR 057)', async () => {
    const a = await open();
    const fired: string[] = [];
    const stop = a.onChange(() => fired.push('change'));
    await a.query({ sql: 'SELECT 1', params: [] }); // answered after the adapter read its baseline
    const id = a.createId();
    await a.mutate([create(id)]).then(() => fired.push('resolved'));
    await a
      .mutate([{ type: 'update', table: 'task', id, values: { title: 'renamed' } }])
      .then(() => fired.push('resolved'));
    await a.mutate([]);
    expect(fired).toEqual(['change', 'resolved', 'change', 'resolved']);
    stop();
    await a.mutate([{ type: 'update', table: 'task', id, values: { title: 'again' } }]);
    expect(fired).toHaveLength(4);
  });

  it('declares its own columns: the creation and change columns exist, and are among those it manages (ADR 057)', async () => {
    const a = await open();
    const id = a.createId();
    await a.mutate([create(id)]);
    const row = (await a.query({ sql: 'SELECT * FROM task WHERE id = ?', params: [id] }))[0] ?? {};
    for (const c of [a.columns.created, a.columns.changed]) expect(Object.keys(row)).toContain(c);
    expect(a.columns.managed).toEqual(expect.arrayContaining([a.columns.created, a.columns.changed]));
  });

  it('a query SQLite refuses rejects, and a write after it is stored (ADR 096, evoluhq/evolu#734)', async () => {
    const a = await open();
    await expect(a.query({ sql: 'SELECT id FROM task WHERE title = 1 +', params: [] })).rejects.toThrow();
    const id = a.createId();
    await a.mutate([create(id)]);
    expect(await read(a, id)).toMatchObject({ title: id });
  });
});

/** A step of an agent's undo list, as core's runner writes one: a local row. */
const step = (id: string, body = '{}'): LocalMutation => ({
  type: 'upsert',
  table: '_agent_step',
  id,
  values: { token: 'token-1', at: '2026-12-06T10:00:00.000Z', body },
});
const steps = async (a: StorageAdapter, id: string) =>
  a.query({ sql: 'SELECT token, body FROM _agent_step WHERE id = ?', params: [id] });

describe.each(ADAPTERS)('newer data in the storage contract: %s', (_name, open) => {
  it('a fresh database holds no data newer than this version (ADR 250 decision 11)', async () => {
    expect(await (await open()).newerData()).toEqual([]);
  });
});

describe.each(ADAPTERS)('local tables in the storage contract: %s', (_name, open) => {
  it('[SYNC-02] a local row and a synced row in one mutate are both stored', async () => {
    const a = await open();
    const [task, local] = [a.createId(), a.createId()];
    await a.mutate([create(task), step(local)]);
    expect(await read(a, task)).toMatchObject({ title: task });
    expect(await steps(a, local)).toEqual([{ token: 'token-1', body: '{}' }]);
  });

  it('[SYNC-02] a local column the table doesn’t have, or an isDeleted, refuses the whole mutation', async () => {
    const a = await open();
    const [task, local] = [a.createId(), a.createId()];
    const unknown: LocalMutation = { type: 'upsert', table: '_agent_step', id: local, values: { tokens: 'x' } };
    await expect(a.mutate([create(task), unknown])).rejects.toBeInstanceOf(UnknownColumnError);
    const deleted: LocalMutation = { type: 'upsert', table: '_agent_step', id: local, values: { isDeleted: 1 } };
    await expect(a.mutate([create(task), deleted])).rejects.toBeInstanceOf(UnknownColumnError);
    expect(await read(a, task)).toBeUndefined();
    expect(await steps(a, local)).toEqual([]);
  });

  it('[SYNC-02] a local row over the sync limit is stored: a local table never syncs', async () => {
    const a = await open();
    const local = a.createId();
    await a.mutate([step(local, JSON.stringify('!'.repeat(700_000)))]);
    expect(await steps(a, local)).toHaveLength(1);
  });

  it('[DATA-13] a local delete removes the row', async () => {
    const a = await open();
    const [kept, gone] = [a.createId(), a.createId()];
    await a.mutate([step(kept), step(gone)]);
    await a.mutate([{ type: 'delete', table: '_agent_step', id: gone }]);
    const rows = await a.query({ sql: 'SELECT id FROM _agent_step WHERE id IN (?, ?)', params: [kept, gone] });
    expect(rows).toEqual([{ id: kept }]);
  });

  it('[SYNC-03] a write to local tables alone calls no onChange listener; one with a synced op does', async () => {
    const a = await open();
    let heard = 0;
    const stop = a.onChange(() => heard++);
    await a.mutate([step(a.createId())]);
    await a.mutate([{ type: 'delete', table: '_agent_step', id: a.createId() }]);
    expect(heard).toBe(0);
    await a.mutate([step(a.createId()), create(a.createId())]);
    expect(heard).toBeGreaterThan(0);
    stop();
  });

  it('[DATA-13] `_ui` is `LocalState`’s alone: a mutation can’t name it', () => {
    // @ts-expect-error `_ui` is no LocalMutation's table
    const ui: LocalMutation = { type: 'upsert', table: '_ui', id: 'x', values: { value: '1' } };
    expect(ui.table).toBe('_ui');
  });
});
