import { describe, expect, it } from 'vitest';
import { UndoStack } from '../commands/undo';
import { compareOrder } from '../ordering';
import { builtinViewId } from '../ids';
import { jumpNumber, sidebarOrder, viewSections } from '../sidebar-order';
import { createTestCore, sidebarGroup, sidebarView, storedRows, writtenElsewhere, type TestCore } from '../testing';
import { BOOKKEEPING, inTx, type ChangeSet, type Tx } from '../tx';
import { listTrash } from '../trash';
import { getView, loadSidebarGroups, loadViews, seedNewAccount, type ViewPatch } from '../views';
import {
  deleteSidebarGroup,
  moveSidebarGroup,
  moveView,
  moveViewToGroup,
  pinTaskAsView,
  renameSidebarGroup,
} from './views';

// [DATA-44] [DATA-66] [DATA-67] ADR 218: arranging the sidebar, the operations.

async function account(): Promise<TestCore> {
  const t = createTestCore();
  await seedNewAccount(t.ctx);
  return t;
}
const run = (t: TestCore, f: (tx: Tx) => Promise<void>) => inTx(t.ctx, f);
/** Each section of Settings → Views' layout (every view, the sidebar's order), by name. */
async function layout(t: TestCore): Promise<[string, string[]][]> {
  const all = viewSections(await loadViews(t.ctx), await loadSidebarGroups(t.ctx));
  return all.sections.map((s) => [s.name, s.views.map((v) => v.name)]);
}
/** What a step wrote: each row's table, id and columns, bookkeeping left out. */
const writes = (set: ChangeSet) =>
  set.forward.map((op) => [
    op.table,
    op.id,
    Object.keys(op.values)
      .filter((c) => c !== BOOKKEEPING)
      .sort(),
  ]);
const groupNames = async (t: TestCore) => (await loadSidebarGroups(t.ctx)).map((g) => g.name);

describe('[DATA-44] renaming a sidebar group', () => {
  it('writes its name, trimmed, and nothing else', async () => {
    const t = await account();
    const home = await sidebarGroup(t, 'Home');
    const before = (await storedRows(t, 'sidebar_group')).find((r) => r.id === home);
    const set = await run(t, (tx) => renameSidebarGroup(tx, t.ctx, { id: home, name: '  Areas ' }));
    expect(writes(set)).toEqual([['sidebar_group', home, ['name']]]);
    const after = (await storedRows(t, 'sidebar_group')).find((r) => r.id === home);
    expect(after).toMatchObject({ name: 'Areas', order_key: before?.order_key });
  });

  it('refuses an empty name, as making one does, and a group that is gone', async () => {
    const t = await account();
    const home = await sidebarGroup(t, 'Home');
    await expect(run(t, (tx) => renameSidebarGroup(tx, t.ctx, { id: home, name: '  ' }))).rejects.toThrow(
      'A group needs a name.',
    );
    await run(t, (tx) => deleteSidebarGroup(tx, t.ctx, { id: home }));
    await expect(run(t, (tx) => renameSidebarGroup(tx, t.ctx, { id: home, name: 'Areas' }))).rejects.toThrow(
      'That sidebar group doesn’t exist.',
    );
  });
});

describe('[DATA-66] moving a sidebar group', () => {
  it('takes the place before or after a neighbour, writing its key alone; the others keep theirs', async () => {
    const t = await account();
    const [a, b, c] = [await sidebarGroup(t, 'A'), await sidebarGroup(t, 'B'), await sidebarGroup(t, 'C')];
    const keys = async () => new Map((await storedRows(t, 'sidebar_group')).map((r) => [r.id, r.order_key]));
    const before = await keys();
    await run(t, (tx) => moveSidebarGroup(tx, t.ctx, { id: c, position: { before: a } }));
    expect(await groupNames(t)).toEqual(['C', 'A', 'B']);
    const set = await run(t, (tx) => moveSidebarGroup(tx, t.ctx, { id: c, position: { after: b } }));
    expect(writes(set)).toEqual([['sidebar_group', c, ['order_key']]]);
    expect(await groupNames(t)).toEqual(['A', 'B', 'C']);
    const after = await keys();
    expect([after.get(a), after.get(b)]).toEqual([before.get(a), before.get(b)]);
  });

  it('[TREE-05] between two groups with one key, the later twin is re-keyed first, so the move lands between them', async () => {
    const t = await account();
    const [a, b, c] = [await sidebarGroup(t, 'A'), await sidebarGroup(t, 'B'), await sidebarGroup(t, 'C')];
    await writtenElsewhere(t, 'sidebar_group', b, { order_key: 'a0' });
    await writtenElsewhere(t, 'sidebar_group', a, { order_key: 'a0' });
    const [first, second] = [a, b].sort(); // twins are drawn by id
    await run(t, (tx) => moveSidebarGroup(tx, t.ctx, { id: c, position: { after: first! } }));
    const drawn = (await loadSidebarGroups(t.ctx)).sort(compareOrder);
    expect(drawn.map((g) => g.id)).toEqual([first, c, second]);
  });

  it('refuses a group that is gone, and a neighbour that is no group', async () => {
    const t = await account();
    const [a, b] = [await sidebarGroup(t, 'A'), await sidebarGroup(t, 'B')];
    await expect(
      run(t, (tx) => moveSidebarGroup(tx, t.ctx, { id: a, position: { after: builtinViewId(t.ctx, 'today') } })),
    ).rejects.toThrow('That position refers to something that isn’t beside it.');
    await run(t, (tx) => deleteSidebarGroup(tx, t.ctx, { id: b }));
    await expect(run(t, (tx) => moveSidebarGroup(tx, t.ctx, { id: b, position: 'first' }))).rejects.toThrow(
      'That sidebar group doesn’t exist.',
    );
  });
});

describe('[DATA-66] moving a view within its section', () => {
  it('a view of a group moves among that group’s views, those not in the sidebar counted; ⌘ numbers follow ([CMD-45])', async () => {
    const t = await account();
    const home = await sidebarGroup(t, 'Home');
    const [errands, hidden, garden] = [
      await sidebarView(t, 'Errands', home),
      await sidebarView(t, 'Hidden', home, false),
      await sidebarView(t, 'Garden', home),
    ];
    // The sidebar shows Errands, Garden: Garden up, before Errands, as the sidebar names it.
    await run(t, (tx) => moveView(tx, t.ctx, { id: garden, position: { before: errands } }));
    expect(await layout(t)).toEqual([['Home', ['Garden', 'Errands', 'Hidden']]]);
    const sidebar = sidebarOrder(await loadViews(t.ctx), await loadSidebarGroups(t.ctx));
    expect([jumpNumber(sidebar, garden), jumpNumber(sidebar, errands)]).toEqual([8, 9]);
    await run(t, (tx) => moveView(tx, t.ctx, { id: hidden, position: { before: garden } }));
    expect(await layout(t)).toEqual([['Home', ['Hidden', 'Garden', 'Errands']]]);
  });

  it('writes only its key: not its group, even when that group is gone (it stays in Saved views, and comes back with it)', async () => {
    const t = await account();
    const home = await sidebarGroup(t, 'Home');
    const errands = await sidebarView(t, 'Errands', home);
    const loose = await sidebarView(t, 'Loose');
    await run(t, (tx) => deleteSidebarGroup(tx, t.ctx, { id: home }));
    const set = await run(t, (tx) => moveView(tx, t.ctx, { id: errands, position: { after: loose } }));
    expect(writes(set)).toEqual([['view', errands, ['order_key']]]);
    expect(await layout(t)).toEqual([['Saved views', ['Loose', 'Errands']]]);
    expect((await getView(t.ctx, errands)).sidebar_group_id).toBe(home);
  });

  it('a built-in view moves among the built-in views (D176)', async () => {
    const t = await account();
    const [inbox, today] = [builtinViewId(t.ctx, 'inbox'), builtinViewId(t.ctx, 'today')];
    await run(t, (tx) => moveView(tx, t.ctx, { id: today, position: { before: inbox } }));
    const sidebar = sidebarOrder(await loadViews(t.ctx), await loadSidebarGroups(t.ctx));
    expect(sidebar.builtin.slice(0, 3).map((v) => v.name)).toEqual(['Today', 'Inbox', 'Upcoming']);
  });

  it('refuses a neighbour in another section: a move up or down never leaves it', async () => {
    const t = await account();
    const home = await sidebarGroup(t, 'Home');
    const errands = await sidebarView(t, 'Errands', home);
    const loose = await sidebarView(t, 'Loose');
    await expect(run(t, (tx) => moveView(tx, t.ctx, { id: loose, position: { before: errands } }))).rejects.toThrow(
      'That position refers to something that isn’t beside it.',
    );
    await expect(
      run(t, (tx) => moveView(tx, t.ctx, { id: loose, position: { after: builtinViewId(t.ctx, 'logbook') } })),
    ).rejects.toThrow('That position refers to something that isn’t beside it.');
  });
});

describe('[DATA-66] moving a view to a sidebar group', () => {
  it('writes its group and its key together, last in that group, or at the place named', async () => {
    const t = await account();
    const [home, work] = [await sidebarGroup(t, 'Home'), await sidebarGroup(t, 'Work')];
    const [errands, standup, loose] = [
      await sidebarView(t, 'Errands', home),
      await sidebarView(t, 'Standup', work),
      await sidebarView(t, 'Loose'),
    ];
    const set = await run(t, (tx) => moveViewToGroup(tx, t.ctx, { id: loose, group: home }));
    expect(writes(set)).toEqual([['view', loose, ['order_key', 'sidebar_group_id']]]);
    expect(await layout(t)).toEqual([
      ['Home', ['Errands', 'Loose']],
      ['Work', ['Standup']],
    ]);
    await run(t, (tx) => moveViewToGroup(tx, t.ctx, { id: errands, group: work, position: { before: standup } }));
    expect(await layout(t)).toEqual([
      ['Home', ['Loose']],
      ['Work', ['Errands', 'Standup']],
    ]);
    await run(t, (tx) => moveViewToGroup(tx, t.ctx, { id: loose, group: null }));
    expect(await layout(t)).toEqual([
      ['Work', ['Errands', 'Standup']],
      ['Saved views', ['Loose']],
    ]);
    expect((await getView(t.ctx, loose)).sidebar_group_id).toBeNull();
  });

  it('a move into the group it is already in writes its group with its key, so the later device’s move wins whole', async () => {
    const t = await account();
    const home = await sidebarGroup(t, 'Home');
    const [errands, garden] = [await sidebarView(t, 'Errands', home), await sidebarView(t, 'Garden', home)];
    const set = await run(t, (tx) =>
      moveViewToGroup(tx, t.ctx, { id: garden, group: home, position: { before: errands } }),
    );
    expect(writes(set)).toEqual([['view', garden, ['order_key', 'sidebar_group_id']]]);
    expect(await layout(t)).toEqual([['Home', ['Garden', 'Errands']]]);
  });

  it('refuses a built-in view, and a group deleted or unknown', async () => {
    const t = await account();
    const home = await sidebarGroup(t, 'Home');
    const loose = await sidebarView(t, 'Loose');
    await expect(
      run(t, (tx) => moveViewToGroup(tx, t.ctx, { id: builtinViewId(t.ctx, 'today'), group: home })),
    ).rejects.toThrow('A built-in view stays with the built-in views.');
    await expect(run(t, (tx) => moveViewToGroup(tx, t.ctx, { id: loose, group: 'no-such-group' }))).rejects.toThrow(
      'That sidebar group doesn’t exist.',
    );
    await run(t, (tx) => deleteSidebarGroup(tx, t.ctx, { id: home }));
    await expect(run(t, (tx) => moveViewToGroup(tx, t.ctx, { id: loose, group: home }))).rejects.toThrow(
      'That sidebar group doesn’t exist.',
    );
  });

  it('[VIEW-05] R-522: Pin as view into a group deleted meanwhile is refused as the move is, and makes no view; into none, Saved views', async () => {
    const t = await account();
    const home = await sidebarGroup(t, 'Home');
    const task = await t.task({ title: 'Garden' });
    await run(t, (tx) => deleteSidebarGroup(tx, t.ctx, { id: home })); // on another device, the picker open here
    const s = await t.schema();
    const before = (await loadViews(t.ctx)).length;
    for (const groupId of [home, 'no-such-group'])
      await expect(
        run(t, (tx) => pinTaskAsView(tx, t.ctx, s, { taskId: task, groupId }).then(() => undefined)),
      ).rejects.toThrow('That sidebar group doesn’t exist.');
    expect(await loadViews(t.ctx)).toHaveLength(before);
    await run(t, (tx) => pinTaskAsView(tx, t.ctx, s, { taskId: task, groupId: null }).then(() => undefined));
    expect(await layout(t)).toEqual([['Saved views', ['Garden']]]);
  });

  it('an edit of a view never writes its group: ViewPatch has no sidebar_group_id', () => {
    // @ts-expect-error -- the group is the sidebar's (ADR 218 decision 11): moveViewToGroup writes it
    const patch: ViewPatch = { sidebar_group_id: 'g1' };
    expect(patch).toBeDefined();
  });
});

describe('[DATA-67] deleting a sidebar group', () => {
  it('deletes its row alone; its views read as in Saved views, and Undo brings the group back with them in it', async () => {
    const t = await account();
    const [home, work] = [await sidebarGroup(t, 'Home'), await sidebarGroup(t, 'Work')];
    const [errands] = [
      await sidebarView(t, 'Errands', home),
      await sidebarView(t, 'Standup', work),
      await sidebarView(t, 'Loose'),
    ];
    const undo = new UndoStack();
    const set = await run(t, (tx) => deleteSidebarGroup(tx, t.ctx, { id: home }));
    undo.push({ label: 'Deleted sidebar group “Home”', set });
    expect(writes(set)).toEqual([['sidebar_group', home, ['isDeleted']]]);
    expect(await layout(t)).toEqual([
      ['Work', ['Standup']],
      ['Saved views', ['Errands', 'Loose']],
    ]);
    expect((await getView(t.ctx, errands)).sidebar_group_id).toBe(home);
    expect(await listTrash(t.ctx)).toEqual([]); // not in the Trash: nothing in it is lost
    await undo.undo(t.ctx);
    expect(await layout(t)).toEqual([
      ['Home', ['Errands']],
      ['Work', ['Standup']],
      ['Saved views', ['Loose']],
    ]);
  });
});
