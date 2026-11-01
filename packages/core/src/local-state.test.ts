import { createMemoryLocalState } from '@cinnabar/storage/local-state';
import { describe, expect, it } from 'vitest';
import { foldOf, isFolded, keepFold, readFolds, VIEW_FOLDS } from './folds';
import { readLocal } from './local-value';

describe('what is collapsed, per view, kept on this device (ADR 167, ADR 188)', () => {
  it('[DATA-13] [CMD-55] a view with nothing kept reads the old list as its tasks collapsed under expanded; Collapse all keeps a mode, not its tasks', async () => {
    const local = createMemoryLocalState({ collapsed: ['a'] }); // kept before ADR 188: collapsed in every view
    let folds = await readFolds(local);
    expect([isFolded(foldOf(folds, 'today'), 'a'), isFolded(foldOf(folds, 'today'), 'b')]).toEqual([true, false]);
    await keepFold(local, 'today', { all: 'collapsed' }, folds.before);
    await keepFold(local, 'today', { task: 'b', collapsed: false }, folds.before); // one opened: an exception
    expect(await readLocal(local, VIEW_FOLDS)).toEqual({ today: { mode: 'collapsed', except: ['b'] } });
    folds = await readFolds(local);
    expect(['a', 'b', 'c'].map((id) => isFolded(foldOf(folds, 'today'), id))).toEqual([true, false, true]);
    expect(isFolded(foldOf(folds, 'inbox'), 'a')).toBe(true); // another view still reads the old list
  });

  it('[DATA-13] a change is applied to what is kept, so another window’s change to the view, or another view, stays; nothing written when nothing changes', async () => {
    const local = createMemoryLocalState({ viewFolds: { today: { mode: 'expanded', except: ['a'] }, inbox: { mode: 'collapsed', except: [] } } });
    const before = new Set<string>();
    await keepFold(local, 'today', { task: 'b', collapsed: true }, before); // this window never saw a collapsed
    expect(await readLocal(local, VIEW_FOLDS)).toEqual({ today: { mode: 'expanded', except: ['a', 'b'] }, inbox: { mode: 'collapsed', except: [] } });
    let writes = 0;
    local.onChange(() => (writes += 1));
    await keepFold(local, 'today', { task: 'a', collapsed: true }, before);
    await keepFold(local, 'someday', { task: 'x', collapsed: false }, before); // a view with nothing kept, a change that changes nothing (review F3 of fad185b)
    await keepFold(local, 'inbox', { all: 'collapsed' }, before); // already so
    expect(writes).toBe(0);
  });

  it('[DATA-13] a view’s entry that doesn’t read is that view’s alone: it reads as nothing kept, the others stay', async () => {
    const local = createMemoryLocalState({ viewFolds: { today: { mode: 'sideways', except: [] }, inbox: { mode: 'collapsed', except: ['x'] }, all: 'a' } });
    expect(await readLocal(local, VIEW_FOLDS)).toEqual({ inbox: { mode: 'collapsed', except: ['x'] } });
    expect(await readLocal(createMemoryLocalState({ viewFolds: ['a'] }), VIEW_FOLDS)).toBeUndefined();
  });
});
