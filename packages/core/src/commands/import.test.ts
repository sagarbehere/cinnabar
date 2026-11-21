import { describe, expect, it } from 'vitest';
import { exportData } from '../export';
import { deleteTasks } from '../operations/tasks';
import { createTestCore, runOp } from '../testing';
import { createDefaultRegistry } from './defaults';

describe('what an import says while it runs (ADR 182)', () => {
  it('[EXP-10] "Importing N tasks…", counting the tasks not deleted as the toast does; "Importing…" for a file that isn\'t an export', async () => {
    const t = createTestCore();
    const [trashed] = [
      await t.task({ title: 'Plan trip' }),
      await t.task({ title: 'Book flights' }),
      await t.task({ title: 'Pack' }),
    ];
    await runOp(t, deleteTasks, { ids: [trashed] }); // in the Trash: exported, not counted ([EXP-05], review F3 of 9c60331)
    const file = await exportData(t.ctx);
    const registry = createDefaultRegistry();
    expect(registry.workingText('data.import', { text: JSON.stringify(file), mode: 'empty' })).toEqual({
      text: 'Importing 2 tasks…',
      note: 'This can take a minute. Keep the app open.',
    });
    expect(registry.workingText('data.import', { text: 'not json', mode: 'merge' })?.text).toBe('Importing…');
    expect(registry.workingText('task.toggleComplete')).toBeUndefined(); // a command that declares nothing shows no dialog
  });
});
