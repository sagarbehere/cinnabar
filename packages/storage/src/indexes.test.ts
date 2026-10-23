import { tmpdir } from 'node:os';
import { describe, expect, it, onTestFinished } from 'vitest';
import type { StorageAdapter } from './adapter';
import { openEvoluNode } from './evolu/node';
import { INDEXES } from './schema';
import { createSqliteAdapter } from './sqlite-adapter';

/** Each index of `INDEXES` the database holds, as `name: table(columns)`. */
async function heldIndexes(storage: StorageAdapter): Promise<string[]> {
  const names = INDEXES.map((i) => i.name);
  // arch-exception(test-storage): the indexes are the physical schema itself, which no core read exposes
  const rows = await storage.query<{ name: string; tbl: string; cols: string }>({
    sql: `SELECT m.name AS name, m.tbl_name AS tbl, (SELECT group_concat(name, ',') FROM (SELECT name FROM pragma_index_info(m.name) ORDER BY seqno)) AS cols
          FROM sqlite_master m WHERE m.type = 'index' AND m.name IN (${names.map(() => '?').join(', ')}) ORDER BY m.name`,
    params: names,
  });
  return rows.map((r) => `${r.name}: ${r.tbl}(${r.cols})`);
}
const expected = INDEXES.map((i) => `${i.name}: ${i.table}(${i.columns.join(',')})`).sort();

describe('the indexes (ADR 178)', () => {
  it('B-48: the stand-in and Evolu hold the same indexes, every one of the list, an id index on each table among them', async () => {
    const stand = createSqliteAdapter({ now: () => '2026-10-23T00:00:00.000Z' });
    onTestFinished(() => stand.close());
    const evolu = await openEvoluNode({ appName: 'indexes', dir: tmpdir(), memoryOnly: true });
    onTestFinished(evolu.dispose);
    expect(await heldIndexes(stand)).toEqual(expected);
    expect(await heldIndexes(evolu.adapter)).toEqual(expected);
    expect(expected).toContain('task_id: task(id)');
  });
});
