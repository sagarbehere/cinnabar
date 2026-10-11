import { systemClock } from '../../../packages/core/src/clock';
import { createContext } from '../../../packages/core/src/context';
import { exportData, type ExportFile } from '../../../packages/core/src/export';
import { seedLarge } from '../../../packages/core/src/seed';
import { createSqliteAdapter } from '../../../packages/storage/src/sqlite-adapter';

/**
 * [UI-29] The large dataset (ADR 050), built through core in Node on the SQLite stand-in and exported
 * (ADR 056): `importFile` loads it in seconds, where seeding in the browser takes ~20 ms a task.
 */
export async function largeExport(tasks: number): Promise<ExportFile> {
  const storage = createSqliteAdapter();
  await seedLarge(storage, { tasks });
  return exportData(createContext({ storage, device: 'mac-studio', clock: systemClock }));
}
