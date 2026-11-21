import { exportData, type ExportFile } from '../../../packages/core/src/export';
import { moveTasks } from '../../../packages/core/src/operations/tasks';
import { seedLarge } from '../../../packages/core/src/seed';
import {
  createTestCore,
  fixedClock,
  repeatStored,
  writtenElsewhere,
  type TestCore,
} from '../../../packages/core/src/testing';
import { inTx } from '../../../packages/core/src/tx';

/** The words that start the titles of `largeExport`'s recurring and plain tasks, which no other title holds. */
export const REPEATING_WORD = 'Recurring';
export const PLAIN_WORD = 'Unrepeated';

/**
 * [UI-29] The large dataset (ADR 050), built through core in Node on the SQLite stand-in and exported
 * (ADR 056): `importFile` loads it in seconds, where seeding in the browser takes ~20 ms a task.
 * `repeating`: that many open tasks with no subtasks and a do date of their own move to the top level and get a daily repeat
 * and a title starting `REPEATING_WORD`, and as many others one starting `PLAIN_WORD`, to complete side by side (ADR 200 decision 36).
 */
export async function largeExport(tasks: number, o: { repeating?: number } = {}): Promise<ExportFile> {
  const core = createTestCore({ clock: fixedClock() }); // the same file every run
  await seedLarge(core.storage, { tasks });
  if (o.repeating) await repeatsAndPlain(core, o.repeating);
  return exportData(core.ctx);
}

async function repeatsAndPlain(core: TestCore, n: number): Promise<void> {
  const leaves = await core.storage.query<{ id: string }>({
    sql: `SELECT t.id FROM task t WHERE t.status = 'open' AND t.do_date IS NOT NULL
          AND NOT EXISTS (SELECT 1 FROM task c WHERE c.parent_id = t.id) ORDER BY t.id LIMIT ?`,
    params: [2 * n],
  });
  if (leaves.length < 2 * n)
    throw new Error(`the dataset has ${leaves.length} open leaves with a do date, not ${2 * n}`);
  const [repeating, plain] = [leaves.slice(0, n).map((r) => r.id), leaves.slice(n).map((r) => r.id)];
  await inTx(core.ctx, (tx) => moveTasks(tx, core.ctx, { ids: [...repeating, ...plain], parent: null })); // top level: a narrowed list holds only them
  for (const id of repeating) await repeatStored(core, id, 'FREQ=DAILY');
  const titled = (ids: string[], word: string) =>
    ids.map((id, i) => ({ table: 'task' as const, id, values: { title: `${word} ${i}` } }));
  await writtenElsewhere(core, [...titled(repeating, REPEATING_WORD), ...titled(plain, PLAIN_WORD)]); // titles, not tags: the file's rows stay as many
}
