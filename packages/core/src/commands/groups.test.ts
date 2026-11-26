import { describe, expect, it } from 'vitest';
import { builtinViewId } from '../ids';
import { commandGroup, movePlace, settingsLayout, type Arrangement } from '../sidebar-order';
import { commandContext, createTestCore, sidebarGroup, sidebarView, type TestCore } from '../testing';
import { getView, loadSidebarGroups, loadViews, seedNewAccount } from '../views';
import type { ArgsOf, CommandId } from './args';
import { createDefaultRegistry } from './defaults';
import type { CommandContext } from './registry';

// [CMD-62] ADR 218: the commands that arrange the sidebar, on the group or view their target names.

const registry = createDefaultRegistry();

async function account(): Promise<TestCore> {
  const t = createTestCore();
  await seedNewAccount(t.ctx);
  return t;
}
/** A command's context as the app makes it: the target's view and group, the list arranged in, over what is loaded. */
async function on(t: TestCore, o: { view?: string; group?: string; in?: Arrangement['in'] }) {
  const [views, groups] = [await loadViews(t.ctx), await loadSidebarGroups(t.ctx)];
  const v = o.view === undefined ? undefined : views.find((x) => x.id === o.view);
  const g = commandGroup({ group: o.group, view: v }, groups); // as the app's context finds it
  const over: Partial<CommandContext> = {
    ...(v ? { view: v } : {}),
    ...(g ? { group: { id: g.id, name: g.name } } : {}),
    arrangement: { in: o.in ?? 'sidebar', views, groups },
  };
  return commandContext(t, over);
}
const offered = async (t: TestCore, o: Parameters<typeof on>[1]) =>
  registry.available((await on(t, o)).ctx).map((c) => c.id);
async function run<K extends CommandId>(t: TestCore, o: Parameters<typeof on>[1], id: K, ...args: ArgsOf<K>) {
  const c = await on(t, o);
  await registry.run(id, c.ctx, ...args);
  return c;
}
async function names(t: TestCore): Promise<[string, string[]][]> {
  const laid = settingsLayout(await loadViews(t.ctx), await loadSidebarGroups(t.ctx));
  return laid.sections.map((s) => [s.name, s.views.map((v) => v.name)]);
}

describe('[CMD-62] where Move up and Move down put a view or a group', () => {
  it('counts neighbours in the list arranged in: the sidebar skips views not in it and hides empty groups; Settings counts both', async () => {
    const t = await account();
    const [home, empty, work] = [
      await sidebarGroup(t, 'Home'),
      await sidebarGroup(t, 'Empty'),
      await sidebarGroup(t, 'Work'),
    ];
    const [errands, hidden, garden] = [
      await sidebarView(t, 'Errands', home),
      await sidebarView(t, 'Hidden', home, false),
      await sidebarView(t, 'Garden', home),
    ];
    await sidebarView(t, 'Standup', work);
    const a = (o: Arrangement['in']): Arrangement => ({ in: o, views: [], groups: [] });
    const [views, groups] = [await loadViews(t.ctx), await loadSidebarGroups(t.ctx)];
    const sidebar = { ...a('sidebar'), views, groups };
    const settings = { ...a('settings'), views, groups };
    expect(movePlace(sidebar, { view: garden }, 'up')).toEqual({ before: errands });
    expect(movePlace(settings, { view: garden }, 'up')).toEqual({ before: hidden });
    expect(movePlace(sidebar, { view: hidden }, 'up')).toBeNull(); // not in the sidebar
    expect(movePlace(sidebar, { view: errands }, 'up')).toBeNull(); // the first of its group
    expect(movePlace(sidebar, { group: work }, 'up')).toEqual({ before: home });
    expect(movePlace(settings, { group: work }, 'up')).toEqual({ before: empty });
    expect(movePlace(sidebar, { group: work }, 'down')).toBeNull();
    const today = builtinViewId(t.ctx, 'today');
    expect(movePlace(sidebar, { view: today }, 'up')).toEqual({ before: builtinViewId(t.ctx, 'inbox') });
  });
});

describe('[CMD-62] the group a command acts on', () => {
  it('the one its target names, else its view’s; none once gone, nor for a built-in view or one in Saved views', async () => {
    const t = await account();
    const [home, work] = [await sidebarGroup(t, 'Home'), await sidebarGroup(t, 'Work')];
    const [errands, loose] = [await sidebarView(t, 'Errands', home), await sidebarView(t, 'Loose')];
    const [views, groups] = [await loadViews(t.ctx), await loadSidebarGroups(t.ctx)];
    const v = (id: string) => views.find((x) => x.id === id);
    expect(commandGroup({ group: work, view: v(errands) }, groups)?.name).toBe('Work');
    expect(commandGroup({ group: undefined, view: v(errands) }, groups)?.name).toBe('Home');
    expect(commandGroup({ group: undefined, view: v(loose) }, groups)).toBeUndefined();
    expect(commandGroup({ group: undefined, view: v(builtinViewId(t.ctx, 'today')) }, groups)).toBeUndefined();
    expect(commandGroup({ group: 'gone', view: undefined }, groups)).toBeUndefined();
  });
});

describe('[CMD-62] the commands', () => {
  it('Move view up and down: offered within its group, not at its ends; each one step, named', async () => {
    const t = await account();
    const home = await sidebarGroup(t, 'Home');
    const [errands, garden] = [await sidebarView(t, 'Errands', home), await sidebarView(t, 'Garden', home)];
    expect(await offered(t, { view: errands })).not.toContain('view.moveUp');
    expect(await offered(t, { view: errands })).toContain('view.moveDown');
    expect(await offered(t, { view: garden })).not.toContain('view.moveDown');
    const c = await run(t, { view: garden }, 'view.moveUp');
    expect(await names(t)).toEqual([['Home', ['Garden', 'Errands']]]);
    expect(c.ctx.undo.nextUndo).toBe('Moved “Garden” up');
  });

  it('Move view to sidebar group…: the picker without a group; a group moves it last there; Saved views takes it out; never a built-in view', async () => {
    const t = await account();
    const [home, work] = [await sidebarGroup(t, 'Home'), await sidebarGroup(t, 'Work')];
    const errands = await sidebarView(t, 'Errands', home);
    await sidebarView(t, 'Standup', work);
    const picked = await run(t, { view: errands }, 'view.moveToGroup', undefined);
    expect(picked.calls).toEqual(['group:move']);
    const moved = await run(t, { view: errands }, 'view.moveToGroup', { group: work });
    expect(moved.ctx.undo.nextUndo).toBe('Moved “Errands” to Work');
    expect(await names(t)).toEqual([
      ['Home', []],
      ['Work', ['Standup', 'Errands']],
    ]);
    const same = await run(t, { view: errands }, 'view.moveToGroup', { group: work }); // the ticked one
    expect(same.ctx.undo.nextUndo).toBeUndefined();
    const out = await run(t, { view: errands }, 'view.moveToGroup', { group: null });
    expect(out.ctx.undo.nextUndo).toBe('Moved “Errands” to Saved views');
    expect((await getView(t.ctx, errands)).sidebar_group_id).toBeNull();
    expect(await offered(t, { view: builtinViewId(t.ctx, 'today') })).not.toContain('view.moveToGroup');
  });

  it('the group commands act on the target’s group, else the open view’s; none for a view in Saved views or a built-in one', async () => {
    const t = await account();
    const [home, work] = [await sidebarGroup(t, 'Home'), await sidebarGroup(t, 'Work')];
    const errands = await sidebarView(t, 'Errands', home);
    await sidebarView(t, 'Standup', work);
    const loose = await sidebarView(t, 'Loose');
    expect(await offered(t, { view: errands })).toEqual(expect.arrayContaining(['group.delete', 'group.moveDown']));
    expect(await offered(t, { view: errands })).not.toContain('group.moveUp');
    for (const v of [loose, builtinViewId(t.ctx, 'today')])
      expect(await offered(t, { view: v })).not.toContain('group.delete');
    const asked = await run(t, { view: errands }, 'group.rename', undefined); // the palette's: its panel's field
    expect(asked.calls).toEqual([`edit-group:${home}`]);
    const renamed = await run(t, { group: home }, 'group.rename', { name: ' Areas ' });
    expect(renamed.ctx.undo.nextUndo).toBe('Renamed sidebar group “Home” to “Areas”');
    const same = await run(t, { group: home }, 'group.rename', { name: 'Areas ' }); // the name it has, spaces aside
    expect(same.ctx.undo.nextUndo).toBeUndefined();
    expect(await offered(t, { view: loose })).not.toContain('group.rename');
    const made = await run(t, {}, 'group.create', undefined); // the palette's: Settings → Views' new group field
    expect(made.calls).toEqual(['edit-group:new']);
    const c = await run(t, { group: work }, 'group.moveUp');
    expect(c.ctx.undo.nextUndo).toBe('Moved sidebar group “Work” up');
    expect((await loadSidebarGroups(t.ctx)).map((g) => g.name)).toEqual(['Work', 'Areas']);
  });

  it('Delete sidebar group asks nothing, names how many views went to Saved views, and Undo brings them back in it ([DATA-67])', async () => {
    const t = await account();
    const [home, work] = [await sidebarGroup(t, 'Home'), await sidebarGroup(t, 'Work')];
    await sidebarView(t, 'Errands', home);
    await sidebarView(t, 'Hidden', home, false);
    const c = await run(t, { group: home }, 'group.delete');
    expect(c.calls).toEqual([]);
    expect(c.ctx.undo.nextUndo).toBe('Deleted sidebar group “Home” · 2 views moved to Saved views');
    expect(await names(t)).toEqual([
      ['Work', []],
      ['Saved views', ['Errands', 'Hidden']],
    ]);
    await registry.run('edit.undo', c.ctx);
    expect(await names(t)).toEqual([
      ['Home', ['Errands', 'Hidden']],
      ['Work', []],
    ]);
    const empty = await run(t, { group: work }, 'group.delete');
    expect(empty.ctx.undo.nextUndo).toBe('Deleted sidebar group “Work”');
  });
});

describe('[UI-115] a drop in the sidebar', () => {
  it('[UI-115] runs the move the drop’s place makes, one step named as the moves are; a place that changes nothing records none', async () => {
    const t = await account();
    const [home, work] = [await sidebarGroup(t, 'Home'), await sidebarGroup(t, 'Work')];
    const [errands, garden] = [await sidebarView(t, 'Errands', home), await sidebarView(t, 'Garden', home)];
    const standup = await sidebarView(t, 'Standup', work);
    const spot = (view: string, upper: boolean) => ({ on: { view }, upper, sectionUpper: upper });
    const up = await run(t, { view: garden }, 'view.dropInSidebar', { spot: spot(errands, true) });
    expect(up.ctx.undo.nextUndo).toBe('Moved “Garden” up');
    const to = await run(t, { view: errands }, 'view.dropInSidebar', { spot: spot(standup, true) });
    expect(to.ctx.undo.nextUndo).toBe('Moved “Errands” to Work');
    expect(await names(t)).toEqual([
      ['Home', ['Garden']],
      ['Work', ['Errands', 'Standup']],
    ]);
    const group = await run(t, { group: home }, 'group.dropInSidebar', { spot: spot(standup, false) });
    expect(group.ctx.undo.nextUndo).toBe('Moved sidebar group “Home” down');
    expect((await loadSidebarGroups(t.ctx)).map((g) => g.name)).toEqual(['Work', 'Home']);
    const out = await run(t, { view: garden }, 'view.dropInSidebar', {
      spot: { on: { heading: null }, upper: true, sectionUpper: true },
    });
    expect(out.ctx.undo.nextUndo).toBe('Moved “Garden” to Saved views');
    // Home is empty now, so hidden: no group's drop counts it
    expect(
      (await run(t, { group: work }, 'group.dropInSidebar', { spot: spot(standup, false) })).ctx.undo.nextUndo,
    ).toBeUndefined();
    const none = await run(t, { view: standup }, 'view.dropInSidebar', { spot: spot(standup, true) });
    expect(none.ctx.undo.nextUndo).toBeUndefined();
  });
});
