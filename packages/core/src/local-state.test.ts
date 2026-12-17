import { createMemoryLocalState } from '@cinnabar/storage/local-state';
import { describe, expect, it } from 'vitest';
import { changedFold, foldKey, foldOf, isFolded, isGroupFolded, keepFold, readFolds, VIEW_FOLDS } from './folds';
import { readLocal } from './local-value';
import { KEPT_HERE_NOT_SETTINGS, LOCAL_STATE, SETTINGS_KEPT_HERE } from './local-state';

describe('what is collapsed, per view, kept on this device (ADR 167, ADR 188)', () => {
  it('[CMD-55] ADR 212’s decision 15 as built: a dimmed copy folds by its id and group, a task’s own row by its id', () => {
    expect([
      foldKey({ id: 't', dimmed: true }, 'P1'),
      foldKey({ id: 't', dimmed: false }, 'P1'),
      foldKey({ id: 't', dimmed: true }),
      foldKey({ id: 't', dimmed: false }),
    ]).toEqual(['t@P1', 't', 't', 't']);
  });

  it('[DATA-13] [CMD-55] a view with nothing kept reads the old list as its tasks collapsed under expanded; Collapse all keeps a mode, not its tasks', async () => {
    const local = createMemoryLocalState({ collapsed: ['a'] }); // kept before ADR 188: collapsed in every view
    let folds = await readFolds(local);
    expect([isFolded(foldOf(folds, 'today'), 'a'), isFolded(foldOf(folds, 'today'), 'b')]).toEqual([true, false]);
    await keepFold(local, 'today', { all: 'collapsed' }, folds.before);
    await keepFold(local, 'today', { row: 'b', collapsed: false }, folds.before); // one opened: an exception
    expect(await readLocal(local, VIEW_FOLDS)).toEqual({
      today: { mode: 'collapsed', except: ['b'], groupMode: 'collapsed', groups: [] },
    });
    folds = await readFolds(local);
    expect(['a', 'b', 'c'].map((id) => isFolded(foldOf(folds, 'today'), id))).toEqual([true, false, true]);
    expect(isFolded(foldOf(folds, 'inbox'), 'a')).toBe(true); // another view still reads the old list
  });

  it('[DATA-13] a change is applied to what is kept, so another window’s change to the view, or another view, stays; nothing written when nothing changes', async () => {
    const local = createMemoryLocalState({
      viewFolds: {
        today: { mode: 'expanded', except: ['a'] },
        inbox: { mode: 'collapsed', except: [], groupMode: 'collapsed', groups: [] },
      },
    });
    const before = new Set<string>();
    await keepFold(local, 'today', { row: 'b', collapsed: true }, before); // this window never saw a collapsed
    expect(await readLocal(local, VIEW_FOLDS)).toEqual({
      today: { mode: 'expanded', except: ['a', 'b'], groupMode: 'expanded', groups: [] },
      inbox: { mode: 'collapsed', except: [], groupMode: 'collapsed', groups: [] },
    });
    let writes = 0;
    local.onChange(() => (writes += 1));
    await keepFold(local, 'today', { row: 'a', collapsed: true }, before);
    await keepFold(local, 'someday', { row: 'x', collapsed: false }, before); // a view with nothing kept, a change that changes nothing (review F3 of fad185b)
    await keepFold(local, 'inbox', { all: 'collapsed' }, before); // already so
    expect(writes).toBe(0);
  });

  it('[DATA-13] a view’s entry that doesn’t read is that view’s alone: it reads as nothing kept, the others stay', async () => {
    const local = createMemoryLocalState({
      viewFolds: { today: { mode: 'sideways', except: [] }, inbox: { mode: 'collapsed', except: ['x'] }, all: 'a' },
    });
    expect(await readLocal(local, VIEW_FOLDS)).toEqual({ inbox: { mode: 'collapsed', except: ['x'] } });
    expect(await readLocal(createMemoryLocalState({ viewFolds: ['a'] }), VIEW_FOLDS)).toBeUndefined();
  });

  it('[DATA-13] [CMD-55] ADR 212’s amendment (b): groups fold apart from tasks, kept as a mode and the groups that differ; a view kept before reads its groups as open; Collapse all folds them too', async () => {
    const local = createMemoryLocalState({ viewFolds: { upcoming: { mode: 'collapsed', except: [] } } }); // tasks collapsed before groups folded
    let fold = foldOf(await readFolds(local), 'upcoming');
    expect([isFolded(fold, 't'), isGroupFolded(fold, '2026-11-21')]).toEqual([true, false]); // its groups open, its tasks as they were
    await keepFold(local, 'upcoming', { group: '2026-11-21', folded: true }, new Set());
    await keepFold(local, 'upcoming', { group: '', folded: true }, new Set()); // "No value"
    fold = foldOf(await readFolds(local), 'upcoming');
    expect(['2026-11-21', '', '2026-11-22'].map((g) => isGroupFolded(fold, g))).toEqual([true, true, false]);
    expect(isFolded(fold, 't')).toBe(true); // the tasks' fold untouched
    const all = changedFold(fold, { all: 'collapsed' });
    expect(['2026-11-22', ''].map((g) => isGroupFolded(all, g))).toEqual([true, true]); // every group, the tasks too
    expect(isGroupFolded(changedFold(all, { group: '', folded: false }), '')).toBe(false); // one opened under it
    expect(changedFold(fold, { group: '', folded: true })).toBe(fold); // already so: the same fold, nothing written
    for (const bad of [
      { groupMode: 'sideways', groups: [] },
      { groupMode: 'collapsed', groups: 'x' },
      { groupMode: 'collapsed' },
    ]) {
      // its groups' part only: open
      const read = foldOf(
        await readFolds(createMemoryLocalState({ viewFolds: { v: { mode: 'collapsed', except: ['a'], ...bad } } })),
        'v',
      );
      expect([isFolded(read, 'b'), isFolded(read, 'a'), isGroupFolded(read, 'g')]).toEqual([true, false, false]);
    }
  });
});

describe('[UI-120] which values kept on this device are settings marked "This device" (ADR 255 decision 6)', () => {
  it('[UI-120] every value kept here is either a setting in Settings, with its row’s label, or named as something else with why', () => {
    const classified = [...SETTINGS_KEPT_HERE.keys(), ...KEPT_HERE_NOT_SETTINGS.keys()];
    expect(new Set(classified).size).toBe(classified.length); // none in both
    expect(new Set(classified)).toEqual(new Set(LOCAL_STATE));
    const labels = [...SETTINGS_KEPT_HERE.values()].flat();
    expect(new Set(labels).size).toBe(labels.length);
    for (const why of KEPT_HERE_NOT_SETTINGS.values()) expect(why.trim()).not.toBe('');
  });
});
