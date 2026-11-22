import { describe, expect, it } from 'vitest';
import { setViewPinned } from './operations/views';
import { jumpNumber, jumpRangeText, SAVED_VIEWS, settingsLayout, sidebarOrder, viewSections } from './sidebar-order';
import { inTx } from './tx';
import { createTestCore, sidebarGroup, sidebarView, type TestCore } from './testing';
import { builtinViewId } from './ids';
import { loadSidebarGroups, loadViews, seedNewAccount } from './views';

async function account(): Promise<TestCore> {
  const t = createTestCore();
  await seedNewAccount(t.ctx);
  return t;
}

async function sidebar(t: TestCore) {
  const views = await loadViews(t.ctx);
  const order = sidebarOrder(views, await loadSidebarGroups(t.ctx));
  const name = (id: string) => views.find((v) => v.id === id)?.name;
  return { order, names: order.inOrder.map((v) => v.name), number: (id: string) => jumpNumber(order, id), name };
}

describe('[CMD-45] the sidebar’s order and ⌘1–9', () => {
  it('a view made later, in an earlier group, comes first and gets the lower number', async () => {
    const t = await account();
    const home = await sidebarGroup(t, 'Home');
    const errands = await sidebarView(t, 'Errands', home);
    const work = await sidebarGroup(t, 'Work');
    const standup = await sidebarView(t, 'Standup', work);
    const garden = await sidebarView(t, 'Garden', home);
    const s = await sidebar(t);
    expect(s.names.slice(7)).toEqual(['Errands', 'Garden', 'Standup']);
    expect([s.number(errands), s.number(garden), s.number(standup)]).toEqual([8, 9, undefined]);
    expect(s.order.sections.map((x) => x.name)).toEqual(['Home', 'Work']);
  });

  it('built-in views first, Saved views last, whenever they were made', async () => {
    const t = await account();
    const loose = await sidebarView(t, 'Loose');
    const home = await sidebarGroup(t, 'Home');
    await sidebarView(t, 'Errands', home);
    const s = await sidebar(t);
    expect(s.names).toEqual([
      'Inbox',
      'Today',
      'Upcoming',
      'Anytime',
      'Someday',
      'Logbook',
      'All tasks',
      'Errands',
      'Loose',
    ]);
    expect(s.order.sections.map((x) => [x.group, x.name])).toEqual([
      [home, 'Home'],
      [null, SAVED_VIEWS],
    ]);
    expect(s.number(loose)).toBe(9);
  });

  it('a view not in the sidebar, built-in or yours, has no number, and the ones after it move up', async () => {
    const t = await account();
    const hidden = await sidebarView(t, 'Hidden', null, false);
    await inTx(t.ctx, (tx) => setViewPinned(tx, t.ctx, { id: builtinViewId(t.ctx, 'upcoming'), pinned: false }));
    const s = await sidebar(t);
    expect(s.number(builtinViewId(t.ctx, 'upcoming'))).toBeUndefined();
    expect(s.number(hidden)).toBeUndefined();
    expect(s.number(builtinViewId(t.ctx, 'anytime'))).toBe(3);
  });

  it('only the first nine get a number', async () => {
    const t = await account();
    const eighth = await sidebarView(t, 'Eighth');
    const ninth = await sidebarView(t, 'Ninth');
    const tenth = await sidebarView(t, 'Tenth');
    const s = await sidebar(t);
    expect([s.number(eighth), s.number(ninth), s.number(tenth)]).toEqual([8, 9, undefined]);
  });

  it('[UI-58] Settings → Views lays out every view, in the sidebar or not, the same way', async () => {
    const t = await account();
    const home = await sidebarGroup(t, 'Home');
    await sidebarView(t, 'Hidden', home, false);
    await sidebarView(t, 'Errands', home);
    const all = viewSections(await loadViews(t.ctx), await loadSidebarGroups(t.ctx));
    expect(all.sections.map((x) => [x.name, x.views.map((v) => v.name)])).toEqual([['Home', ['Hidden', 'Errands']]]);
  });
});

describe('[UI-58] a sidebar group’s ⌘ numbers, in Settings → Views', () => {
  it('the first and the last of its views’ numbers; one alone; none when none has one', () => {
    const key = (n: number) => `⌘${n}`;
    expect(jumpRangeText([5, 6, 7], key)).toBe('⌘5–7');
    expect(jumpRangeText([9, undefined], key)).toBe('⌘9');
    expect(jumpRangeText([undefined], key)).toBeUndefined();
    expect(jumpRangeText([], key)).toBeUndefined();
  });

  it('Settings lays out every group, an empty one too; the sidebar hides it', async () => {
    const t = await account();
    const empty = await sidebarGroup(t, 'Empty');
    const [views, groups] = [await loadViews(t.ctx), await loadSidebarGroups(t.ctx)];
    expect(settingsLayout(views, groups).sections.map((x) => [x.group, x.views.length])).toEqual([[empty, 0]]);
    expect(sidebarOrder(views, groups).sections).toEqual([]);
  });
});
