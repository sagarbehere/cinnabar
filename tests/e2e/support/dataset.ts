import { exportData, type ExportFile } from '../../../packages/core/src/export';
import { seedLarge } from '../../../packages/core/src/seed';
import { createTestCore, fixedClock } from '../../../packages/core/src/testing';

/**
 * [UI-29] The large dataset (ADR 050), built through core in Node on the SQLite stand-in and exported
 * (ADR 056): `importFile` loads it in seconds, where seeding in the browser takes ~20 ms a task.
 */
export async function largeExport(tasks: number): Promise<ExportFile> {
  const { ctx, storage } = createTestCore({ clock: fixedClock() }); // the same file every run
  await seedLarge(storage, { tasks });
  return exportData(ctx);
}
