import { describe, expect, it } from 'vitest';
import { commandContext, liveTasks, openTestCore } from '../testing';
import { seedNewAccount } from '../views';
import { createDefaultRegistry } from './defaults';
import { UNDO_DEPTH } from './undo';

// On SQLite only (not `testCore`, so the Evolu project doesn't run it): 401 writes took 10 s on Evolu alone and past its
// timeout beside the end-to-end tests. The depth's rule through real undos on both adapters, at a small limit, is
// commands.test.ts's [CMD-15].
describe('the undo stack’s depth', () => {
  it('[CMD-15] a stack as the app makes it holds the last 200 commands; the oldest goes first', async () => {
    const t = await openTestCore({ adapter: 'sqlite' });
    await seedNewAccount(t.ctx);
    const { ctx } = commandContext(t); // `new UndoStack()`, as the app makes it
    const registry = createDefaultRegistry();
    for (let i = 0; i <= UNDO_DEPTH; i++) await registry.run('task.new', ctx, { title: `Task ${i}` });
    let undone = 0;
    while (ctx.undo.canUndo) {
      await ctx.undo.undo(t.ctx);
      undone++;
    }
    expect(undone).toBe(200);
    expect((await liveTasks(t)).map((r) => r.title)).toEqual(['Task 0']); // the oldest, out of reach
  });
});
