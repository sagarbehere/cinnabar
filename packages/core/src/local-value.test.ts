import { createMemoryLocalState } from '@cinnabar/storage/local-state';
import { describe, expect, it } from 'vitest';
import { COLLAPSED, keepFold, VIEW_FOLDS } from './folds';
import { readLocal, updateLocal } from './local-value';
import { windowsLocalState } from './testing';

describe('a kept value read, changed and written back (ADR 167, R-304)', () => {
  it('[DATA-13] two windows changing one value at once: each change is kept, neither written over', async () => {
    const both = async (local: ReturnType<typeof windowsLocalState>) => {
      await Promise.all([
        keepFold(local, 'today', { task: 'a', collapsed: true }, new Set()),
        keepFold(local, 'today', { task: 'b', collapsed: true }, new Set()),
      ]);
      return (await readLocal(local, VIEW_FOLDS))?.today?.except;
    };
    expect(await both(windowsLocalState())).toEqual(['a', 'b']);
    expect(await both(windowsLocalState({}, { unlocked: true }))).toHaveLength(1); // without the lock, one window's is lost
  });

  it('[DATA-13] writes only what the change keeps, and answers what it says; a change that fails writes nothing and the next still runs', async () => {
    const local = createMemoryLocalState({ collapsed: ['a'] });
    let writes = 0;
    local.onChange(() => (writes += 1));
    expect(await updateLocal(local, COLLAPSED, (kept) => ({ answer: kept }))).toEqual(['a']);
    expect(writes).toBe(0);
    const failed = updateLocal(local, COLLAPSED, () => {
      throw new Error('a change that fails');
    });
    const next = updateLocal(local, COLLAPSED, (kept) => ({ keep: null, answer: kept?.length }));
    await expect(failed).rejects.toThrow('a change that fails');
    expect([await next, writes, await readLocal(local, COLLAPSED)]).toEqual([1, 1, undefined]);
  });
});
