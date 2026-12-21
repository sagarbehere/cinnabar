import { FIXTURE_TODAY } from '@cinnabar/filter/testing';
import { afterEach, describe, expect, it } from 'vitest';
import { accountIsNewer } from '../../packages/core/src/agent/gate';
import { createDefaultRegistry } from '../../packages/core/src/commands/defaults';
import { UndoStack } from '../../packages/core/src/commands/undo';
import { exportData } from '../../packages/core/src/export';
import { doneCopyId } from '../../packages/core/src/ids';
import { maintenance } from '../../packages/core/src/maintenance';
import { updateTask } from '../../packages/core/src/operations/tasks';
import { SYNCED_TABLES } from '../../packages/core/src/tables';
import {
  commandContext,
  createTestCore,
  liveTasks,
  readTask,
  repeatStored,
  runOp,
  storedRows,
  type TestCore,
} from '../../packages/core/src/testing';
import { testDir } from '../setup/test-dir';
import { replicas, type Replicas } from './harness';
import { completedOnStack } from './recurring-helpers';

// [DATA-23] [AGENT-21] ADR 263 decision 4, on real Evolu replicas through a relay (lesson 11): a build without reminders
// opens a database a reminders build (TestFlight build 2960) wrote, which holds the withdrawn column `task.kind`, while
// another device still on that build keeps writing it. The column is no fault to the app, only newer data to an agent;
// a whole row carried into a write leaves it out where it is null and refuses a value in it.

let sync: Replicas | undefined;
afterEach(async () => {
  await sync?.close();
  sync = undefined;
});

/** The schema of a build with reminders: this version's and the withdrawn column. */
const WITH_KIND = { task: { kind: 'text' } } as const;

/** Every synced table's rows on `device`, the storage's own columns with them, as text to compare. */
const everything = async (device: TestCore) =>
  JSON.stringify(await Promise.all(SYNCED_TABLES.map((table) => storedRows(device, table))));

const registry = createDefaultRegistry();

describe('a database a reminders build wrote, opened by a build without reminders (ADR 263 decision 4)', () => {
  it('[DATA-23] [AGENT-21] lists, reads, edits, completes, undoes and redoes with no fault while another device writes the column; repairs write nothing; an agent counts it as newer data; its export imports by the one rule', async () => {
    const phone = { dir: testDir('withdrawn-column'), appName: 'withdrawn-column' };

    // On build 2960: a repeating task (its `kind` null) and a reminder.
    const before = await replicas(['phone'], { files: { phone }, newer: { phone: WITH_KIND } });
    const old = before.devices.phone!;
    const daily = await old.task({ title: 'Water plants', do_date: FIXTURE_TODAY }, { asLeft: true });
    await repeatStored(old, daily, 'FREQ=DAILY');
    const reminder = await old.task({ title: 'Dentist' });
    await before.newerWrite('phone', 'task', { id: reminder, kind: 'reminder' }); // as that build made it one
    const { mnemonic } = before;
    await before.close();

    // The phone updated to this version, beside a device still on build 2960.
    sync = await replicas(['phone', 'other'], { mnemonic, files: { phone }, newer: { other: WITH_KIND } });
    const phoneNow = sync.devices.phone!;
    await sync.settled(); // fails on any fault Evolu reports
    const another = await sync.devices.other!.task({ title: 'School closes early' });
    await sync.newerWrite('other', 'task', { id: another, kind: 'reminder' }); // that build still makes reminders
    await sync.settled();

    expect((await liveTasks(phoneNow)).map((t) => t.title).sort()).toEqual([
      'Dentist',
      'School closes early',
      'Water plants',
    ]);
    for (const id of [daily, reminder, another]) await readTask(phoneNow, id);

    await runOp(phoneNow, updateTask, { id: reminder, patch: { title: 'Dentist at 4' } });
    expect((await readTask(phoneNow, reminder)).title).toBe('Dentist at 4');

    const undo = await completedOnStack(phoneNow, daily);
    const copy = doneCopyId(phoneNow.ctx, daily, FIXTURE_TODAY);
    expect((await storedRows(phoneNow, 'task', { id: copy }))[0]).toMatchObject({ status: 'done', kind: null });
    expect(await readTask(phoneNow, daily)).toMatchObject({ status: 'open', do_date: '2026-09-28' });
    await undo.undo(phoneNow.ctx);
    expect(await readTask(phoneNow, daily)).toMatchObject({ status: 'open', do_date: FIXTURE_TODAY });
    await undo.redo(phoneNow.ctx);
    expect(await readTask(phoneNow, daily)).toMatchObject({ status: 'open', do_date: '2026-09-28' });
    await sync.settled();

    const held = await everything(phoneNow);
    await maintenance(phoneNow.ctx);
    expect(await everything(phoneNow)).toBe(held);

    expect(await phoneNow.storage.newerData()).toContain('task.kind');
    expect(await accountIsNewer(phoneNow.ctx)).toContain('task.kind');

    // Its export holds the column: a reminder's value refuses the file, naming it; without it, the column is left out.
    const file = await exportData(phoneNow.ctx);
    const fresh = () => createTestCore();
    const importInto = (t: TestCore, f: typeof file) =>
      registry.run('data.import', commandContext({ ctx: t.ctx }, { undo: new UndoStack() }).ctx, {
        text: JSON.stringify(f),
        mode: 'empty',
      });
    await expect(importInto(fresh(), file)).rejects.toThrow('fields this version doesn’t know: task.kind');
    const rows = file.tables.task ?? [];
    expect(rows.find((r) => r.id === reminder)).toMatchObject({ kind: 'reminder' }); // set while the phone had the column
    const clean = fresh();
    const withoutIt = rows.filter((r) => r.id !== reminder);
    expect(withoutIt.every((r) => 'kind' in r && r.kind === null)).toBe(true); // the other's reminder arrived set aside
    await importInto(clean, { ...file, tables: { ...file.tables, task: withoutIt } });
    expect(new Set((await liveTasks(clean)).map((t) => t.title))).toEqual(
      new Set(['School closes early', 'Water plants']),
    );
    expect((await storedRows(clean, 'task')).some((r) => 'kind' in r)).toBe(false);
  });
});
