import { execFile } from 'node:child_process';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it, onTestFinished } from 'vitest';
import type { MutationOp, Row, StorageAdapter, TableName } from './adapter';
import { openEvoluNode } from './evolu/node';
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
  ['Evolu', async () => {
    const opened = await openEvoluNode({ appName: 'contract', relays: [], dir: tmpdir(), memoryOnly: true });
    onTestFinished(opened.dispose); // R-118: each test's database is closed after it
    return opened.adapter;
  }],
];

const tick = () => new Promise((r) => setTimeout(r, 5)); // so updatedAt can differ from createdAt
const read = async (a: StorageAdapter, id: string): Promise<Row | undefined> =>
  (await a.query({ sql: 'SELECT title, status, notes, isDeleted, createdAt, updatedAt FROM task WHERE id = ?', params: [id] }))[0];
const insert = (id: string, values: Row = {}): MutationOp => ({ type: 'insert', table: 'task', values: { id, title: id, status: 'open', ...values } });

describe.each(ADAPTERS)('storage contract: %s', (_name, open) => {
  it('an insert stores the given columns; createdAt is set, updatedAt and isDeleted are not', async () => {
    const a = await open();
    const id = a.createId();
    expect((await a.mutate([insert(id)])).ids).toEqual([id]);
    expect(await read(a, id)).toMatchObject({ title: id, status: 'open', notes: null, isDeleted: null, updatedAt: null, createdAt: expect.any(String) });
  });

  it('an update writes only the given columns, keeps createdAt and sets updatedAt', async () => {
    const a = await open();
    const id = a.createId();
    await a.mutate([insert(id, { notes: 'n' })]);
    const before = await read(a, id);
    await tick();
    await a.mutate([{ type: 'update', table: 'task', id, values: { title: 'renamed' } }]);
    const after = await read(a, id);
    expect(after).toMatchObject({ title: 'renamed', status: 'open', notes: 'n', createdAt: before?.createdAt });
    expect(String(after?.updatedAt) > String(before?.createdAt)).toBe(true);
  });

  it('an update of a row that isn’t there creates it with just those columns, and no createdAt (as sync can)', async () => {
    const a = await open();
    const id = a.createId();
    await a.mutate([{ type: 'update', table: 'task', id, values: { title: 'ghost' } }]);
    expect(await read(a, id)).toMatchObject({ title: 'ghost', status: null, createdAt: null, updatedAt: expect.any(String) });
  });

  it('an insert or upsert of an id that exists updates the given columns only', async () => {
    const a = await open();
    const id = a.createId();
    await a.mutate([insert(id, { notes: 'n' })]);
    await a.mutate([{ type: 'insert', table: 'task', values: { id, status: 'done' } }]);
    await a.mutate([{ type: 'upsert', table: 'task', id, values: { isDeleted: 1 } }]);
    expect(await read(a, id)).toMatchObject({ title: id, status: 'done', notes: 'n', isDeleted: 1 });
  });

  it('writing null clears a column', async () => {
    const a = await open();
    const id = a.createId();
    await a.mutate([insert(id, { notes: 'n' })]);
    await a.mutate([{ type: 'update', table: 'task', id, values: { notes: null } }]);
    expect((await read(a, id))?.notes).toBeNull();
  });

  it('[SYNC-02] a column the schema doesn’t have is refused, and nothing of that mutation is written', async () => {
    const a = await open();
    const ok = a.createId();
    const bad = a.createId();
    await expect(a.mutate([insert(ok), { type: 'update', table: 'task', id: bad, values: { titel: 'typo' } }])).rejects.toThrow(/Unknown column task\.titel/);
    expect(await read(a, ok)).toBeUndefined();
  });

  it('[SYNC-02] a value storage can’t hold is refused before anything is written', async () => {
    const a = await open();
    const ok = a.createId();
    for (const value of [true, Number.NaN, { x: 1 }, undefined]) {
      await expect(a.mutate([insert(ok), { type: 'update', table: 'task', id: ok, values: { notes: value as never } }])).rejects.toThrow(/can’t store/);
    }
    expect(await read(a, ok)).toBeUndefined();
  });

  it('every column of every table, id and isDeleted can be written', async () => {
    const a = await open();
    for (const [table, columns] of Object.entries(SCHEMA) as [TableName, Record<string, unknown>][]) {
      const values = Object.fromEntries(Object.keys(columns).map((c) => [c, null]));
      await expect(a.mutate([{ type: 'insert', table, values: { ...values, id: a.createId(), isDeleted: 0 } }]), table).resolves.toBeDefined();
    }
  });

  it('unknown columns are reported before bad values, all of them ([EXP-08] can name them)', async () => {
    const a = await open();
    const op: MutationOp = { type: 'insert', table: 'task', values: { id: a.createId(), colour: true as never, size: 1 } };
    await expect(a.mutate([op])).rejects.toMatchObject({ name: 'UnknownColumnError', columns: ['task.colour', 'task.size'] });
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
    await a.mutate([insert(id)]).then(() => fired.push('resolved'));
    await a.mutate([{ type: 'update', table: 'task', id, values: { title: 'renamed' } }]).then(() => fired.push('resolved'));
    await a.mutate([]);
    expect(fired).toEqual(['change', 'resolved', 'change', 'resolved']);
    stop();
    await a.mutate([{ type: 'update', table: 'task', id, values: { title: 'again' } }]);
    expect(fired).toHaveLength(4);
  });

  it('declares its own columns: the creation and change columns exist, and are among those it manages (ADR 057)', async () => {
    const a = await open();
    const id = a.createId();
    await a.mutate([insert(id)]);
    const row = (await a.query({ sql: 'SELECT * FROM task WHERE id = ?', params: [id] }))[0] ?? {};
    for (const c of [a.columns.created, a.columns.changed]) expect(Object.keys(row)).toContain(c);
    expect(a.columns.managed).toEqual(expect.arrayContaining([a.columns.created, a.columns.changed]));
  });
});

// ADR 096: a query SQLite refuses rejects, and the adapter keeps working: a write after it is stored.
const REFUSED = 'SELECT id FROM task WHERE title = 1 +';

it('a query SQLite refuses rejects, and a write after it is stored (SQLite stand-in, ADR 096)', async () => {
  const a = createSqliteAdapter();
  await expect(a.query({ sql: REFUSED, params: [] })).rejects.toThrow();
  const id = a.createId();
  await a.mutate([insert(id)]);
  expect(await read(a, id)).toMatchObject({ title: id });
});

/**
 * The same on Evolu, in a child process: there the query throws out of Evolu's worker and never
 * settles, which would fail this run and hang the test (measured, ADR 096). The script says what the
 * query and the write after it did; a death on the uncaught error leaves no result.
 */
const PROBE = (refuseFirst: boolean) => `
import { tmpdir } from 'node:os';
import { openEvoluNode } from ${JSON.stringify(join(import.meta.dirname, 'evolu', 'node.ts'))};
const settle = (p, ms) => Promise.race([p.then(() => 'resolved', () => 'rejected'), new Promise((r) => setTimeout(() => r('hung'), ms))]);
const a = (await openEvoluNode({ appName: 'contract-734', relays: [], dir: tmpdir(), memoryOnly: true })).adapter;
const id = a.createId();
const query = ${refuseFirst} ? await settle(a.query({ sql: ${JSON.stringify(REFUSED)}, params: [] }), 2000) : 'skipped';
const write = await settle(a.mutate([{ type: 'insert', table: 'task', values: { id, title: 'after', status: 'open' } }]), 2000);
const rows = write === 'resolved' ? await a.query({ sql: 'SELECT title FROM task WHERE id = ?', params: [id] }) : [];
console.log('RESULT ' + JSON.stringify({ query, stored: rows.length === 1 }));
process.exit(0);
`;

/** Runs the probe; `stored` is false when the child died or said nothing. */
async function probeEvolu(refuseFirst: boolean): Promise<{ query?: string; stored: boolean }> {
  const file = join(mkdtempSync(join(tmpdir(), 'contract-734-')), 'probe.mts');
  writeFileSync(file, PROBE(refuseFirst));
  const out = await new Promise<string>((resolve) => {
    // Node itself, not npx, so the time limit stops the process that runs the probe. A death is an outcome here.
    execFile(process.execPath, ['--import', 'tsx', file], { timeout: 10_000 }, (_error, stdout) => resolve(stdout));
  });
  const line = out.split('\n').find((l) => l.startsWith('RESULT '));
  return line ? (JSON.parse(line.slice('RESULT '.length)) as { query: string; stored: boolean }) : { stored: false };
}

it('on Evolu, a write after a query SQLite refuses is lost today: evoluhq/evolu#734 (ADR 096)', async () => {
  expect((await probeEvolu(false)).stored, 'the probe itself works: a write with no failing query before it is stored').toBe(true);
  const after = await probeEvolu(true);
  expect(after.stored, 'evoluhq/evolu#734 looks fixed: make this the ordinary case on both adapters (ADR 096)').toBe(false);
}, 30_000);
