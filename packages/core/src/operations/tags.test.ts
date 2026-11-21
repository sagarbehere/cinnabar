// Tag operations with no command and no UI (ADR 077 unit e3): what the agent and Settings → Tags both call.
import { describe, expect, it } from 'vitest';
import { tagUsage } from '../tags';
import { inTx } from '../tx';
import { deleteTaskTx } from '../trash';
import { tagsOf } from '../task-tags';
import { createTestCore, type TestCore } from '../testing';
import { renameTag, type RenamedTag } from './tags';

const rename = async (t: TestCore, input: { from: string; to: string; merge?: boolean }) => {
  let result: RenamedTag | undefined;
  await inTx(t.ctx, async (tx) => void (result = await renameTag(tx, t.ctx, input)));
  return result;
};

describe('renameTag (ADR 077 unit e3, R10)', () => {
  it('[UI-65] into a new name: renamed at once', async () => {
    const t = createTestCore();
    const a = await t.task({ title: 'a', tags: ['wrk'] });
    expect(await rename(t, { from: 'wrk', to: 'work' })).toEqual({ renamed: true });
    expect(await tagsOf(t.ctx, a)).toEqual(['work']);
  });

  it('[UI-65] into an existing tag without merge: nothing is written, and the result names the tag and its tasks', async () => {
    const t = createTestCore();
    const a = await t.task({ title: 'a', tags: ['wrk'] });
    await t.task({ title: 'b', tags: ['work'] });
    await t.task({ title: 'c', tags: ['work', 'calls'] });
    expect(await rename(t, { from: 'wrk', to: '#Work' })).toEqual({ needsConfirmation: { into: 'work', tasks: 2 } });
    expect(await tagsOf(t.ctx, a)).toEqual(['wrk']);
  });

  it('[UI-65] with merge: the tags merge, and each task has it once', async () => {
    const t = createTestCore();
    const a = await t.task({ title: 'a', tags: ['wrk', 'work'] });
    const b = await t.task({ title: 'b', tags: ['wrk'] });
    expect(await rename(t, { from: 'wrk', to: 'work', merge: true })).toEqual({ renamed: true });
    expect(await tagsOf(t.ctx, a)).toEqual(['work']);
    expect(await tagsOf(t.ctx, b)).toEqual(['work']);
    expect(await tagUsage(t.ctx)).toEqual([{ tag: 'work', tasks: 2, done: 0 }]);
  });

  it('[UI-65] a tag only tasks in the Trash have is merged into without asking', async () => {
    const t = createTestCore();
    const a = await t.task({ title: 'a', tags: ['wrk'] });
    const trashed = await t.task({ title: 'b', tags: ['work'] });
    await inTx(t.ctx, (tx) => deleteTaskTx(tx, t.ctx, trashed));
    expect(await rename(t, { from: 'wrk', to: 'work' })).toEqual({ renamed: true });
    expect(await tagsOf(t.ctx, a)).toEqual(['work']);
  });
});
