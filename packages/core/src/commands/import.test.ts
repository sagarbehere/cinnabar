import { describe, expect, it } from 'vitest';
import { exportData } from '../export';
import { createTestCore } from '../testing';
import { createDefaultRegistry } from './defaults';

describe('what an import says while it runs (ADR 182)', () => {
  it('[EXP-10] "Importing N tasks…", counting the tasks not deleted as the toast does; "Importing…" for a file that isn\'t an export', async () => {
    const t = createTestCore();
    for (const title of ['Plan trip', 'Book flights', 'Pack']) await t.task({ title });
    const file = await exportData(t.ctx);
    const [first] = file.tables.task ?? [];
    first!.isDeleted = 1; // in the Trash, as an export holds one ([EXP-05])
    first!.deleted_at = t.ctx.clock.now();
    const registry = createDefaultRegistry();
    expect(registry.workingText('data.import', { text: JSON.stringify(file), mode: 'empty' })).toBe('Importing 2 tasks…');
    expect(registry.workingText('data.import', { text: 'not json', mode: 'merge' })).toBe('Importing…');
    expect(registry.workingText('task.toggleComplete')).toBeUndefined(); // a command that declares nothing shows no dialog
  });
});
