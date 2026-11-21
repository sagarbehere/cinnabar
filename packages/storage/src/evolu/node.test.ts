import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Name } from '@evolu/common';
import { describe, expect, it } from 'vitest';
import { testDir } from '../../../../tests/setup/test-dir';
import { deleteNodeDatabaseFiles } from './node';

describe('Evolu 8.26’s DeleteDatabaseFiles in Node (review F4 of b12ced5)', () => {
  const remove = (dir: string, name: string) => deleteNodeDatabaseFiles(dir)(name as Name)(undefined as never);

  it('[UI-93] deletes the database’s file and its journal; one already gone counts as deleted', async () => {
    const dir = testDir('node-delete');
    for (const f of ['acct.db', 'acct.db-journal', 'other.db']) writeFileSync(join(dir, f), 'x');
    expect((await remove(dir, 'acct')).ok).toBe(true);
    expect(['acct.db', 'acct.db-journal', 'other.db'].map((f) => existsSync(join(dir, f)))).toEqual([
      false,
      false,
      true,
    ]);
    expect((await remove(dir, 'acct')).ok).toBe(true);
  });

  it('[UI-93] a file it can’t delete is Evolu’s UnknownError, not a throw', async () => {
    const dir = testDir('node-delete');
    mkdirSync(join(dir, 'held.db')); // a folder where the file would be: rmSync without `recursive` refuses it
    const result = await remove(dir, 'held');
    expect(result.ok ? null : result.error.type).toBe('UnknownError');
  });
});
