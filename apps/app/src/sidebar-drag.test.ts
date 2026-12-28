import { describe, expect, it } from 'vitest';
import { inboxWith } from './state/testing';

// [UI-115] A view's or a sidebar group's drag in the sidebar, through the store (review F6 of eab814b): what it draws, and
// the drop's command at its turn.

/** The Inbox with "Plan trip" pinned into the group Home and "Call mum" into Work. */
async function twoGroups(o: { keyGlyphs?: () => boolean } = {}) {
  const t = await inboxWith(['Plan trip', 'Call mum'], o);
  for (const [i, name] of ['Home', 'Work'].entries()) {
    await t.store.run('group.create', { name });
    const group = t.store.state.groups.find((g) => g.name === name)!.id;
    await t.store.run('task.pinAsView', { groupId: group }, t.store.testing.on([t.ids[i]!]));
  }
  await t.store.testing.idle();
  const id = (name: string) => t.store.state.views.find((v) => v.name === name)!.id;
  const group = (name: string) => t.store.state.groups.find((g) => g.name === name)!.id;
  return { ...t, id, group };
}

describe('[UI-115] a drag in the sidebar', () => {
  it('[UI-115] draws its ghost, its hint and where core’s move puts it; the drop runs that move, one step named as the moves are', async () => {
    const t = await twoGroups();
    const s = t.store;
    s.startSidebarDrag({ view: t.id('Plan trip') }, 10, 10);
    expect(s.sidebar.value.groups.map((g) => g.name)).toEqual(['Home', 'Work', 'Saved views']); // Saved views shows to take it
    s.sidebarDragOver(12, 40, { on: { view: t.id('Call mum') }, upper: true, sectionUpper: true });
    const drawn = s.sidebarDragView.value!;
    expect(drawn.ghost).toMatchObject({ title: 'Plan trip', bare: true });
    expect(drawn.hint.map((h) => h.text)).toEqual(['Drop between views to move it', expect.stringMatching(/cancels$/)]);
    expect(drawn.mark).toEqual({ view: t.id('Call mum'), edge: 'top' });
    await s.endSidebarDrag();
    await s.testing.idle();
    expect(s.state.sidebarDrag).toBeNull();
    expect(s.sidebar.value.groups.map((g) => [g.name, g.views.map((v) => v.name)])).toEqual([
      ['Work', ['Plan trip', 'Call mum']],
    ]); // Home is empty now, so hidden
    expect(s.state.toast?.message).toBe('Moved “Plan trip” to Work');
  });

  it('[UI-115] a spot that changes nothing is unmarked and its drop runs nothing; off the views, nothing; Esc cancels', async () => {
    const t = await twoGroups();
    const s = t.store;
    const before = s.state.toast; // the pin's
    s.startSidebarDrag({ group: t.group('Home') }, 0, 0);
    s.sidebarDragOver(0, 0, { on: { heading: t.group('Home') }, upper: true, sectionUpper: true }); // where it is
    expect(s.sidebarDragView.value?.mark).toBeNull();
    s.sidebarDragOver(0, 0, null);
    await s.endSidebarDrag();
    await s.testing.idle();
    expect(s.state.toast).toBe(before); // no step
    s.startSidebarDrag({ group: t.group('Home') }, 0, 0);
    s.sidebarDragOver(0, 0, { on: { view: t.id('Call mum') }, upper: false, sectionUpper: false });
    expect(s.sidebarDragView.value?.mark).toEqual({ section: t.group('Work'), edge: 'bottom' });
    s.cancelSidebarDrag();
    expect(s.sidebarDragView.value).toBeNull();
    expect(s.sidebar.value.groups.map((g) => g.name)).toEqual(['Home', 'Work']);
  });

  it('[UI-115] an item gone (another device deleted it) starts no drag; without key glyphs the hint names no key', async () => {
    const t = await twoGroups({ keyGlyphs: () => false });
    const s = t.store;
    s.startSidebarDrag({ group: 'gone' }, 0, 0);
    expect(s.state.sidebarDrag).toBeNull();
    s.startSidebarDrag({ group: t.group('Work') }, 0, 0);
    expect(s.sidebarDragView.value?.hint).toEqual([{ text: 'Drop between groups to move it' }]);
    s.sidebarDragOver(0, 0, { on: { view: t.id('Plan trip') }, upper: true, sectionUpper: true });
    await s.endSidebarDrag();
    await s.testing.idle();
    expect(s.state.groups.map((g) => g.name)).toEqual(['Work', 'Home']);
    expect(s.state.toast?.message).toBe('Moved sidebar group “Work” up');
  });
});
