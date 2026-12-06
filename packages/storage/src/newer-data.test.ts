import { describe, expect, it } from 'vitest';
import { SCHEMA_QUARANTINE } from './schema';
import { createSqliteAdapter } from './sqlite-adapter';

// ADR 250 decision 11: what `newerData` counts as synced data this version doesn't know, on the stand-in, which reads
// it with the same SQL as Evolu (`newerDataOf`). Evolu's side: tests/integration/evolu-adapter.test.ts, tests/sync.

describe('newer data (ADR 250 decision 11)', () => {
  it('a fresh database holds none', async () => {
    expect(await createSqliteAdapter().newerData()).toEqual([]);
  });

  it('a column or a table a newer device sent, set aside on arrival, is named once', async () => {
    const a = createSqliteAdapter();
    a.receivedFromNewer({ table: 'task', id: 'a', column: 'flavour', value: 'mint' });
    a.receivedFromNewer({ table: 'task', id: 'b', column: 'flavour', value: 'lime' });
    a.receivedFromNewer({ table: 'flavours', id: 'c', column: 'name', value: 'mint' });
    a.receivedFromNewer({ table: 'flavours', id: 'c', column: 'isDeleted', value: 0 }); // a storage column: not counted
    expect(await a.newerData()).toEqual(['flavours.name', 'task.flavour']);
  });

  it('a change set aside for its clock, or one to a local table, is no newer data', async () => {
    const a = createSqliteAdapter();
    const quarantine = a.db.prepare(
      'INSERT INTO evolu_message_quarantine ("timestamp", "table", "id", "column", "value", "reason") VALUES (?, ?, ?, ?, ?, ?)',
    );
    quarantine.run('1', 'task', 'a', 'title', 'Later', 1); // drift
    quarantine.run('2', '_agent_step', 'b', 'body', '{}', SCHEMA_QUARANTINE); // a local table's, received
    quarantine.run('3', 'task', 'c', 'title', 'Known', SCHEMA_QUARANTINE); // a known column: applied once it is due
    expect(await a.newerData()).toEqual([]);
  });

  it('a column or a table a newer build added to this database is named, though nothing is set aside', async () => {
    const a = createSqliteAdapter();
    a.db.exec('ALTER TABLE task ADD COLUMN flavour TEXT');
    a.db.exec(
      'CREATE TABLE flavours (id TEXT PRIMARY KEY, name TEXT, createdAt TEXT, updatedAt TEXT, isDeleted INTEGER)',
    );
    a.db.exec('CREATE TABLE _later (id TEXT PRIMARY KEY, value TEXT)'); // a local table: not synced data
    expect(await a.newerData()).toEqual(['flavours.name', 'task.flavour']);
  });
});
