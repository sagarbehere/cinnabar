import { describe, expect, it } from 'vitest';
import { createSidebarGroup, createView, setViewPinned } from './operations/views';
import { jumpNumber, SAVED_VIEWS, sidebarOrder, viewPlaceText, viewSections } from './sidebar-order';
import { inTx } from './tx';
import { createTestCore, type TestCore } from './testing';
import { builtinViewId } from './ids';
import { loadSidebarGroups, loadViews, seedNewAccount } from './views';

/** A view of your own, made as the app makes one, in `group` (or Saved views). */
async function view(t: TestCore, name: string, group: string | null = null, pinned = true): Promise<string> {
  const s = await t.schema();
  let id = '';
  await inTx(
    t.ctx,
    async (tx) =>
      void (id = await createView(tx, t.ctx, s, { name, filter: { all: [] }, sidebar_group_id: group, pinned })),
  );
  return id;
}
async function group(t: TestCore, name: string): Promise<string> {
  let id = '';
  await inTx(t.ctx, async (tx) => void (id = await createSidebarGroup(tx, t.ctx, { name })));
  return id;
}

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
    const home = await group(t, 'Home');
    const errands = await view(t, 'Errands', home);
    const work = await group(t, 'Work');
    const standup = await view(t, 'Standup', work);
    const garden = await view(t, 'Garden', home);
    const s = await sidebar(t);
    expect(s.names.slice(7)).toEqual(['Errands', 'Garden', 'Standup']);
    expect([s.number(errands), s.number(garden), s.number(standup)]).toEqual([8, 9, undefined]);
    expect(s.order.sections.map((x) => x.name)).toEqual(['Home', 'Work']);
  });

  it('built-in views first, Saved views last, whenever they were made', async () => {
    const t = await account();
    const loose = await view(t, 'Loose');
    const home = await group(t, 'Home');
    await view(t, 'Errands', home);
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
    const hidden = await view(t, 'Hidden', null, false);
    await inTx(t.ctx, (tx) => setViewPinned(tx, t.ctx, { id: builtinViewId(t.ctx, 'upcoming'), pinned: false }));
    const s = await sidebar(t);
    expect(s.number(builtinViewId(t.ctx, 'upcoming'))).toBeUndefined();
    expect(s.number(hidden)).toBeUndefined();
    expect(s.number(builtinViewId(t.ctx, 'anytime'))).toBe(3);
  });

  it('only the first nine get a number', async () => {
    const t = await account();
    const eighth = await view(t, 'Eighth');
    const ninth = await view(t, 'Ninth');
    const tenth = await view(t, 'Tenth');
    const s = await sidebar(t);
    expect([s.number(eighth), s.number(ninth), s.number(tenth)]).toEqual([8, 9, undefined]);
  });

  it('[UI-58] Settings → Views lays out every view, in the sidebar or not, the same way', async () => {
    const t = await account();
    const home = await group(t, 'Home');
    await view(t, 'Hidden', home, false);
    await view(t, 'Errands', home);
    const all = viewSections(await loadViews(t.ctx), await loadSidebarGroups(t.ctx));
    expect(all.sections.map((x) => [x.name, x.views.map((v) => v.name)])).toEqual([['Home', ['Hidden', 'Errands']]]);
  });
});

describe('[UI-58] where a view sits, in Settings → Views', () => {
  it('your view: its group, then its ⌘ number when it has one; a built-in view: its number only', () => {
    expect(viewPlaceText({ group: 'g1', name: 'Home' }, '⌘8')).toBe('in the “Home” group · ⌘8');
    expect(viewPlaceText({ group: null, name: SAVED_VIEWS }, '⌘8')).toBe('in Saved views · ⌘8');
    expect(viewPlaceText({ group: 'g1', name: 'Home' }, undefined)).toBe('in the “Home” group');
    expect(viewPlaceText('builtin', '⌘3')).toBe('⌘3');
    expect(viewPlaceText('builtin', undefined)).toBeUndefined();
  });
});
