import { describe, expect, it } from 'vitest';
import { builtinViewId } from './ids';
import { sidebarDrop, type SidebarSpot } from './sidebar-drop';
import { sidebarOrder } from './sidebar-order';
import { createTestCore, sidebarGroup, sidebarView, type TestCore } from './testing';
import { loadSidebarGroups, loadViews, seedNewAccount } from './views';

// [UI-115] ADR 218 decision 7: where a drop in the sidebar puts a view or a sidebar group.

async function account(): Promise<TestCore> {
  const t = createTestCore();
  await seedNewAccount(t.ctx);
  return t;
}
const loaded = async (t: TestCore) => ({ views: await loadViews(t.ctx), groups: await loadSidebarGroups(t.ctx) });
const onView = (view: string, upper: boolean, sectionUpper = upper): SidebarSpot => ({
  on: { view },
  upper,
  sectionUpper,
});
const onHeading = (heading: string | null, sectionUpper = true): SidebarSpot => ({
  on: { heading },
  upper: true,
  sectionUpper,
});

describe('[UI-115] a view dropped in the sidebar', () => {
  it('[UI-115] on the upper half of a view goes before it, on the lower half after it, in that view’s section', async () => {
    const t = await account();
    const [home, work] = [await sidebarGroup(t, 'Home'), await sidebarGroup(t, 'Work')];
    const [errands, garden, cellar] = [
      await sidebarView(t, 'Errands', home),
      await sidebarView(t, 'Garden', home),
      await sidebarView(t, 'Cellar', home),
    ];
    const standup = await sidebarView(t, 'Standup', work);
    const a = await loaded(t);
    expect(sidebarDrop(a, { view: cellar }, onView(errands, true))).toEqual({
      kind: 'view',
      id: cellar,
      group: home,
      position: { before: errands },
      dir: 'up',
    });
    expect(sidebarDrop(a, { view: errands }, onView(cellar, false))).toMatchObject({
      dir: 'down',
      position: { after: cellar },
    });
    expect(sidebarDrop(a, { view: errands }, onView(standup, false))).toEqual({
      kind: 'viewTo',
      id: errands,
      group: work,
      position: { after: standup },
    });
    // a place that changes nothing takes no drop: itself, or beside itself
    for (const spot of [onView(garden, true), onView(garden, false), onView(errands, false), onView(cellar, true)])
      expect(sidebarDrop(a, { view: garden }, spot)).toBeNull();
  });

  it('[UI-115] on a heading goes last in that section; an empty group’s and Saved views’ headings take it while one of yours is dragged', async () => {
    const t = await account();
    const [home, empty] = [await sidebarGroup(t, 'Home'), await sidebarGroup(t, 'Empty')];
    const [errands, garden] = [await sidebarView(t, 'Errands', home), await sidebarView(t, 'Garden', home)];
    const a = await loaded(t);
    expect(sidebarDrop(a, { view: errands }, onHeading(empty))).toEqual({
      kind: 'viewTo',
      id: errands,
      group: empty,
      position: 'last',
    });
    expect(sidebarDrop(a, { view: errands }, onHeading(null))).toMatchObject({ kind: 'viewTo', group: null });
    expect(sidebarDrop(a, { view: errands }, onHeading(home))).toMatchObject({
      kind: 'view',
      position: 'last',
      dir: 'down',
    });
    expect(sidebarDrop(a, { view: garden }, onHeading(home))).toBeNull(); // last already
    const shown = (dragged?: { view: string }) => sidebarOrder(a.views, a.groups, dragged).sections.map((s) => s.name);
    expect(shown()).toEqual(['Home']);
    expect(shown({ view: errands })).toEqual(['Home', 'Empty', 'Saved views']);
    expect(shown({ view: builtinViewId(t.ctx, 'today') })).toEqual(['Home']); // a built-in view goes in none of them
  });

  it('[UI-115] a built-in view only among the built-in views, yours never among them; a view not in the sidebar takes no drop', async () => {
    const t = await account();
    const home = await sidebarGroup(t, 'Home');
    const errands = await sidebarView(t, 'Errands', home);
    const hidden = await sidebarView(t, 'Hidden', home, false);
    const [inbox, today] = [builtinViewId(t.ctx, 'inbox'), builtinViewId(t.ctx, 'today')];
    const a = await loaded(t);
    expect(sidebarDrop(a, { view: today }, onView(inbox, true))).toMatchObject({ kind: 'view', dir: 'up' });
    expect(sidebarDrop(a, { view: today }, onView(errands, true))).toBeNull();
    expect(sidebarDrop(a, { view: today }, onHeading(home))).toBeNull();
    expect(sidebarDrop(a, { view: errands }, onView(today, false))).toBeNull();
    expect(sidebarDrop(a, { view: hidden }, onView(errands, true))).toBeNull();
  });
});

describe('[UI-115] a sidebar group dropped in the sidebar', () => {
  it('[UI-115] on the upper half of a group’s part goes before it, the lower after; Saved views: last; the built-in views: first', async () => {
    const t = await account();
    const [home, work, play] = [
      await sidebarGroup(t, 'Home'),
      await sidebarGroup(t, 'Work'),
      await sidebarGroup(t, 'Play'),
    ];
    await sidebarGroup(t, 'Empty'); // not shown, so not counted
    const [errands, standup] = [await sidebarView(t, 'Errands', home), await sidebarView(t, 'Standup', work)];
    await sidebarView(t, 'Chess', play);
    const loose = await sidebarView(t, 'Loose');
    const a = await loaded(t);
    // the halves are the section's, not the row's: the lower half of a group's first view can still be its upper half
    expect(sidebarDrop(a, { group: play }, onView(errands, false, true))).toEqual({
      kind: 'group',
      id: play,
      position: { before: home },
      dir: 'up',
    });
    expect(sidebarDrop(a, { group: home }, onHeading(work, false))).toMatchObject({
      position: { after: work },
      dir: 'down',
    });
    expect(sidebarDrop(a, { group: home }, onView(loose, true))).toMatchObject({ position: 'last', dir: 'down' });
    expect(sidebarDrop(a, { group: home }, onHeading(null))).toMatchObject({ position: 'last' });
    expect(sidebarDrop(a, { group: play }, onView(builtinViewId(t.ctx, 'today'), false))).toMatchObject({
      position: 'first',
      dir: 'up',
    });
    for (const spot of [onHeading(work), onView(standup, false, false), onHeading(home, false)])
      expect(sidebarDrop(a, { group: work }, spot)).toBeNull(); // where it is
  });
});
