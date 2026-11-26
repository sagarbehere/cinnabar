import { cpSync } from 'node:fs';
import { afterEach, describe, expect, it } from 'vitest';
import { updateTask } from '../../packages/core/src/operations/tasks';
import { readTask, runOp, type TestCore } from '../../packages/core/src/testing';
import { testDir } from '../setup/test-dir';
import { replicas, type Replicas } from './harness';

// [SYNC-21] ADR 234 decision 2: a backup restored onto a new phone is a copy of the old phone's database, opened while
// the old phone stays in use. Evolu stamps each change with (millis, counter, node id); two copies stamping with one
// node id could make two changes one timestamp, and sync would keep only one. Evolu 8.27 gives every session a new
// random node id, so the copy writes as a device of its own. If an upgrade ever stamps a copied database with its
// stored node id, this test fails, and ADR 234 is revisited.

let sync: Replicas | undefined;
afterEach(async () => {
  await sync?.close();
  sync = undefined;
});

/** The node id of each change to a task's title this device holds, by the value written: a timestamp's last 8 of 16 bytes. */
async function titleNodes(t: TestCore): Promise<Record<string, string>> {
  // arch-exception(test-storage): a change's node id is Evolu's own column, in its history, which no core read or storedRows() exposes; it only reads
  const rows = await t.storage.query<{ value: string; node: string }>({
    sql: `SELECT value, hex(substr(timestamp, 9, 8)) AS node FROM evolu_history WHERE "column" = 'title' ORDER BY value`,
    params: [],
  });
  return Object.fromEntries(rows.map((r) => [r.value, r.node]));
}

describe('a backup restored onto another device (ADR 234)', () => {
  it('[SYNC-21] a copy of a database file opens as a second device: both edit one task at once, and they and a device joining by the phrase converge, each copy writing under its own node id', async () => {
    const oldPhone = { dir: testDir('restore-old'), appName: 'restore' };
    const newPhone = { dir: testDir('restore-new'), appName: 'restore' };

    // The old phone, its database on disk, makes a task and closes: the state a backup holds.
    const before = await replicas(['old'], { files: { old: oldPhone } });
    const id = await (before.devices.old as TestCore).task({ title: 'Plan trip' });
    const { mnemonic } = before;
    await before.close();
    sync = undefined;
    cpSync(oldPhone.dir, newPhone.dir, { recursive: true }); // the restore: the same file, on another phone

    sync = await replicas(['old', 'new'], { mnemonic, files: { old: oldPhone, new: newPhone } });
    const { old, new: restored } = sync.devices as Record<'old' | 'new', TestCore>;
    await sync.settled(); // both open holding the same task
    await sync.concurrently(async () => {
      await Promise.all([
        runOp(old, updateTask, { id, patch: { title: 'Book flights' } }),
        runOp(restored, updateTask, { id, patch: { title: 'Book hotel' } }),
      ]);
    });
    const joined = await sync.join('joined');
    await sync.settled();

    const titles = await Promise.all([old, restored, joined].map(async (t) => (await readTask(t, id)).title));
    expect(new Set(titles).size).toBe(1);
    expect(['Book flights', 'Book hotel']).toContain(titles[0]);
    // Every change kept on every device, each under its own session's node id: the copy's differs from the one stored
    // in the file it was copied from (the old phone's first session) and from the old phone's own now.
    const nodes = await titleNodes(joined);
    expect(Object.keys(nodes)).toEqual(['Book flights', 'Book hotel', 'Plan trip']);
    expect(new Set(Object.values(nodes)).size).toBe(3);
    for (const t of [old, restored]) expect(await titleNodes(t)).toEqual(nodes);
  });
});
