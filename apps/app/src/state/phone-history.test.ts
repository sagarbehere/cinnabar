// [UI-87] ADR 172 decision 3, D67: Back, and the history entries that let iOS's edge swipe and the browser's back reach it.
import { describe, expect, it } from 'vitest';
import { createTestStore, memoryHistory } from './testing';

/** A store in the phone's arrangement (or the desktop's), on a browser history in memory. */
async function backStore(o: { phone?: boolean; depth?: number } = {}) {
  const history = memoryHistory();
  for (let d = 1; d <= (o.depth ?? 0); d++) history.host.push(d); // entries a reload kept
  const { store, core } = await createTestStore({
    arrangement: { phone: () => o.phone ?? true, follow: () => undefined },
    history: history.host,
  });
  /** Lets the browser answer, the queue run what it posted, and the entries follow, as many turns as that takes. */
  const settle = async () => {
    for (let i = 0; i < 10; i++) {
      await Promise.resolve();
      await store.idle();
    }
  };
  await settle();
  return { store, core, history, settle };
}

describe('Back on the phone (ADR 172 decision 3)', () => {
  it('[UI-87] each thing open has an entry: a swipe closes a task’s screen, then the list for the views screen; at the bottom a Safari tab’s back leaves the page', async () => {
    const { store, history, settle } = await backStore();
    expect(history.depth()).toBe(1); // the list over the views screen
    await store.run('task.new', { title: 'Plan trip' });
    await store.run('detail.open');
    await settle();
    expect([store.phoneTop.value, history.depth()]).toEqual(['detail', 2]);
    history.back(); // iOS's edge swipe
    await settle();
    expect([store.phoneTop.value, history.depth()]).toEqual(['main', 1]);
    history.back();
    await settle();
    expect([store.phoneTop.value, history.depth()]).toEqual(['views', 0]);
    history.back();
    await settle();
    expect([store.phoneTop.value, history.left()]).toEqual(['views', true]);
  });

  it('[UI-87] something closed another way takes its entry with it: Esc, a control, Show views', async () => {
    const { store, history, settle } = await backStore();
    await store.run('task.new', { title: 'Plan trip' });
    await store.run('detail.open');
    await settle();
    await store.runKey('Escape');
    await settle();
    expect([store.phoneTop.value, history.depth()]).toEqual(['main', 1]);
    await store.run('settings.open');
    await settle();
    expect(history.depth()).toBe(2);
    await store.run('view.showViews');
    await settle();
    expect([store.phoneTop.value, history.depth()]).toEqual(['views', 0]);
  });

  it('[UI-87] the browser’s forward on the views screen brings back the view’s list, after Show views too; into what Show views closed, undone', async () => {
    const { store, history, settle } = await backStore();
    await store.run('settings.open');
    await settle();
    expect(history.depth()).toBe(2);
    await store.run('view.showViews');
    await settle();
    expect([store.phoneTop.value, history.depth()]).toEqual(['views', 0]);
    history.forward(); // iOS's swipe from the right edge
    await settle();
    expect([store.phoneTop.value, store.state.screen, history.depth()]).toEqual(['main', 'list', 1]); // the list, not Settings
    history.forward(); // into Settings, which Show views closed: undone, what is open decides
    await settle();
    expect([store.phoneTop.value, store.state.screen, history.depth()]).toEqual(['main', 'list', 1]);
  });

  it('[UI-87] forward brings back what Back closed, a screen at a time: Settings’ screens, Settings, a task’s screen', async () => {
    const { store, history, settle } = await backStore();
    const shown = () => [store.state.screen, store.state.settings.phoneScreen, history.depth()];
    await store.run('settings.open');
    await store.openSettings('views');
    await settle();
    expect(shown()).toEqual(['settings', 'section', 3]);
    history.back(); // the owner's iPhone: Settings → a section, swiped back to the sections
    history.back(); // and Settings closed
    await settle();
    expect(shown()).toEqual(['list', 'sections', 1]);
    history.forward(); // iOS's swipe from the right edge
    await settle();
    expect(shown()).toEqual(['settings', 'sections', 2]);
    history.forward();
    await settle();
    expect(shown()).toEqual(['settings', 'section', 3]); // the section it was on
    history.forward(); // nothing further ahead: undone
    await settle();
    expect(shown()).toEqual(['settings', 'section', 3]);

    await store.runKey('Escape');
    await store.run('task.new', { title: 'Plan trip' });
    await store.run('detail.open');
    await settle();
    history.back();
    await settle();
    expect([store.phoneTop.value, history.depth()]).toEqual(['main', 1]);
    history.forward(); // the task's screen, for the task still selected
    await settle();
    expect([store.phoneTop.value, history.depth()]).toEqual(['detail', 2]);
  });

  it('[UI-87] forward brings back the Trash with its rows read, Help on its page, Help’s pane, and a view’s list', async () => {
    const { store, history, settle } = await backStore();
    await store.run('task.new', { title: 'Plan trip' });
    await store.run('task.delete');
    await store.run('trash.open');
    await settle();
    history.back();
    await settle();
    expect(store.state.screen).toBe('list');
    history.forward();
    await settle();
    expect([store.state.screen, store.state.trash.items.map((i) => i.title)]).toEqual(['trash', ['Plan trip']]);

    await store.runKey('Escape');
    await store.openHelp('syntax');
    await settle();
    history.back();
    await settle();
    history.forward();
    await settle();
    expect([store.state.screen, store.state.helpPage]).toEqual(['help', 'syntax']);

    await store.runKey('Escape');
    await store.run('help.filterSyntax');
    await settle();
    expect(store.state.helpPane).toBe('syntax');
    history.back();
    await settle();
    expect(store.state.helpPane).toBeNull();
    history.forward();
    await settle();
    expect(store.state.helpPane).toBe('syntax');

    await store.runKey('Escape');
    await settle();
    history.back(); // the view's list, back to the views screen
    await settle();
    expect(store.phoneTop.value).toBe('views');
    history.forward();
    await settle();
    expect(store.phoneTop.value).toBe('main');
  });

  it('[UI-87] a forward after something else opened or changed, or into a menu or the view editor, is undone', async () => {
    const { store, history, settle } = await backStore();
    const shown = () => [store.state.screen, store.state.settings.phoneScreen, history.depth()];
    await store.run('settings.open');
    await store.openSettings('views');
    await settle();
    history.back();
    await settle();
    await store.runKey('Escape'); // Settings closed another way: what Back left is no longer open
    await settle();
    history.forward();
    await settle();
    expect(shown()).toEqual(['list', 'sections', 1]);

    await store.run('task.new', { title: 'Plan trip' });
    await store.run('detail.open');
    await settle();
    history.back();
    await settle();
    await store.run('settings.open'); // something else opened: the task's screen is no longer ahead
    await settle();
    history.back();
    await settle();
    history.forward(); // Settings, which Back closed: back again
    await settle();
    expect(store.state.screen).toBe('settings');
    history.forward(); // nothing more: the task's screen went when Settings was opened
    await settle();
    expect([store.state.screen, store.phoneTop.value]).toEqual(['settings', 'main']);

    await store.runKey('Escape');
    const view = store.state.views[1]!.id;
    await store.testing.openViewEditor(view);
    await settle();
    history.back(); // the view editor closed
    await settle();
    history.forward(); // never brought back: its Back may have discarded or asked
    await settle();
    expect(store.state.screen).toBe('list');
  });

  it('[UI-84] [UI-87] “‹” is Back through the history: the same path as the swipe', async () => {
    const { store, history, settle } = await backStore();
    await store.run('task.new', { title: 'Plan trip' });
    await store.run('detail.open');
    await settle();
    await store.run('app.back');
    await settle();
    expect([store.phoneTop.value, history.depth()]).toEqual(['main', 1]);
    expect(history.length()).toBe(3); // it went back over the task's entry, not around it
  });

  it('[UI-87] B-67: a row’s, a view’s and a Trash row’s menu each has its entry, and Back closes it first', async () => {
    const { store, history, settle } = await backStore();
    for (const menu of ['row', 'view', 'trash'] as const) {
      store.menuShown(menu, true);
      await settle();
      expect(history.depth(), menu).toBe(2); // over the list's entry
      history.back();
      await settle();
      expect([store.state.menu, history.depth()], menu).toEqual([null, 1]);
    }
  });

  it('[UI-87] [UI-84] the “⋯” menu closes first, then the task’s screen', async () => {
    const { store, history, settle } = await backStore();
    await store.run('task.new', { title: 'Plan trip' });
    await store.run('detail.open');
    store.menuShown('task', true);
    await settle();
    expect(history.depth()).toBe(3);
    history.back();
    await settle();
    expect([store.state.menu, store.phoneTop.value]).toEqual([null, 'detail']);
    expect(store.taskScreenMenu.value.map((i) => i.id)).toEqual([
      'task.newSubtask',
      'task.moveTo',
      'task.toggleKind',
      'task.copyLink',
      'task.delete',
    ]); // [UI-84] [UI-123] [CMD-64]
  });

  it('[UI-67] [UI-87] Back over the view editor with changes asks first; Back again keeps editing; with none, it closes to where it was opened', async () => {
    const { store, history, settle } = await backStore();
    await store.run('settings.open');
    await store.testing.openViewEditor(store.state.views[0]!.id, { returnTo: 'settings' });
    await settle();
    store.editorSession.value!.setName('Capture');
    history.back();
    await settle();
    expect([store.state.screen, store.state.editor?.leaving ? 'asking' : null]).toEqual(['editor', 'asking']);
    history.back(); // Esc's order: the question first, which keeps editing
    await settle();
    expect([store.state.screen, store.state.editor?.leaving ?? null]).toEqual(['editor', null]);
    store.editorSession.value!.setName(store.state.views[0]!.name); // its changes undone
    history.back();
    await settle();
    expect([store.state.screen, store.state.settings.section]).toEqual(['settings', 'views']); // [UI-58] back where Edit view… was chosen
    history.back();
    await settle();
    expect([store.state.screen, store.phoneTop.value]).toEqual(['list', 'main']);
  });

  it('[UI-87] Settings goes back a screen at a time: an item’s panel, its section, the sections, then what it was opened over; the view editor comes back to its view (D74)', async () => {
    const { store, history, settle } = await backStore();
    const shown = () => [store.state.screen, store.state.settings.phoneScreen, history.depth()];
    await store.run('settings.open');
    await settle();
    expect(shown()).toEqual(['settings', 'sections', 2]);
    await store.openSettings('views');
    await settle();
    expect(shown()).toEqual(['settings', 'section', 3]);
    const first = store.state.settings.selectedViewsItem;
    await store.runKey('ArrowDown'); // [UI-74] ↑ ↓ select, and open nothing
    await settle();
    expect([store.state.settings.selectedViewsItem === first, ...shown()]).toEqual([false, 'settings', 'section', 3]);
    const view = store.state.views[1]!.id;
    store.settings.selectViewsItem(view); // a tap on it
    await settle();
    expect([store.state.settings.selectedViewsItem, ...shown()]).toEqual([view, 'settings', 'panel', 4]);
    await store.testing.openViewEditor(view, { returnTo: 'settings' });
    await settle();
    expect(shown()).toEqual(['editor', 'panel', 5]);
    history.back();
    await settle();
    expect(shown()).toEqual(['settings', 'panel', 4]); // [UI-58] back to the view it was opened from
    history.back();
    await settle();
    expect(shown()).toEqual(['settings', 'section', 3]);
    await store.run('app.back'); // "‹"
    await settle();
    expect(shown()).toEqual(['settings', 'sections', 2]);
    history.back();
    await settle();
    expect([store.state.screen, history.depth()]).toEqual(['list', 1]);
  });

  it('[UI-60] [UI-87] Help, as Settings: its list of pages, a page over it, Back a screen at a time; opened at a page, over the list; forward brings each back', async () => {
    const { store, history, settle } = await backStore();
    const shown = () => [store.state.screen, store.state.helpPhoneScreen, store.state.helpPage, history.depth()];
    await store.run('help.open');
    await settle();
    expect(shown()).toEqual(['help', 'pages', 'creating', 2]);
    await store.openHelp('syntax'); // a tap on its row
    await settle();
    expect(shown()).toEqual(['help', 'page', 'syntax', 3]);
    await store.run('app.back'); // "‹ Help"
    await settle();
    expect(shown()).toEqual(['help', 'pages', 'syntax', 2]); // back on the list; the page last shown is kept
    history.forward();
    await settle();
    expect(shown()).toEqual(['help', 'page', 'syntax', 3]);
    history.back();
    await settle();
    history.back();
    await settle();
    expect([store.state.screen, history.depth()]).toEqual(['list', 1]);
    history.forward();
    await settle();
    expect(shown()).toEqual(['help', 'pages', 'syntax', 2]);

    await store.runKey('Escape'); // Esc closes Help whole, from either screen, as on the desktop
    await store.openHelp('about'); // a command naming the page
    await settle();
    expect(shown()).toEqual(['help', 'page', 'about', 3]);
    await store.runKey('Escape');
    await settle();
    expect([store.state.screen, history.depth()]).toEqual(['list', 1]);
  });

  it('[UI-60] [UI-86] Help asked for on the keyboard shortcuts’ page on the phone keeps the page it shows, the first offered: the store and the screen agree', async () => {
    const { store, settle } = await backStore();
    await store.openHelp('keys'); // the phone's arrangement offers no shortcuts' page
    await settle();
    expect([store.state.screen, store.state.helpPhoneScreen, store.state.helpPage]).toEqual([
      'help',
      'page',
      'creating',
    ]);
    const desktop = await backStore({ phone: false });
    await desktop.store.openHelp('keys');
    expect(desktop.store.state.helpPage).toBe('keys');
  });

  it('[UI-117] About’s Licence over About, Back to About, then to the list; forward brings it back; a page opened afresh has none', async () => {
    const { store, history, settle } = await backStore();
    const shown = () => [store.state.helpPhoneScreen, store.state.helpPage, store.state.helpSubpage, history.depth()];
    await store.run('help.open');
    await store.openHelp('about');
    await settle();
    expect(shown()).toEqual(['page', 'about', null, 3]);
    await store.run('help.licence'); // About's row
    await settle();
    expect(shown()).toEqual(['subpage', 'about', 'licence', 4]);
    await store.run('app.back'); // "‹ About"
    await settle();
    expect(shown()).toEqual(['page', 'about', null, 3]);
    history.forward();
    await settle();
    expect(shown()).toEqual(['subpage', 'about', 'licence', 4]);
    history.back();
    await settle();
    history.back();
    await settle();
    expect(shown()).toEqual(['pages', 'about', null, 2]);
    await store.run('help.licence');
    await store.openHelp('syntax'); // another page, its tab or a command: the page under About goes
    await settle();
    expect(shown()).toEqual(['page', 'syntax', null, 3]);
  });

  it('[UI-87] an item shown as a screen that goes takes it back to its list; a tag renamed keeps it (review F1 of 8e79ece)', async () => {
    const { store, core, history, settle } = await backStore();
    await core.task({ title: 'Call the bank', tags: ['calls'] });
    await store.openSettings('views');
    await settle();
    const view = store.state.views[1]!.id;
    store.settings.selectViewsItem(view);
    await settle();
    expect([store.state.settings.phoneScreen, history.depth()]).toEqual(['panel', 4]);
    await store.runControl('view.delete', { view }); // its Delete…
    await settle();
    expect([
      store.state.settings.selectedViewsItem === view,
      store.state.settings.phoneScreen,
      history.depth(),
    ]).toEqual([false, 'section', 3]);
    await store.openSettings('tags');
    await settle();
    store.settings.tagActions.select('calls');
    await settle();
    await store.settings.tagActions.rename('calls', 'phone', false);
    await settle();
    expect([store.state.settings.selectedTag, store.state.settings.phoneScreen]).toEqual(['phone', 'panel']);
  });

  it('[UI-87] a tag deleted, the last one too, and a property deleted take their screens back to the list; a tag merged by its rename keeps its screen (review F2 of a143e85)', async () => {
    const { store, core, settle } = await backStore();
    await core.task({ title: 'Call the bank', tags: ['calls', 'errands'] });
    await store.openSettings('tags');
    await settle();
    const shows = () => [store.state.settings.selectedTag, store.state.settings.phoneScreen];
    store.settings.tagActions.select('calls');
    await settle();
    await store.settings.tagActions.rename('calls', 'errands', true); // merged into the other
    await settle();
    expect(shows()).toEqual(['errands', 'panel']);
    await store.runControl('tag.delete', { args: { tag: 'errands' } }); // the last tag
    await settle();
    expect(shows()).toEqual([null, 'section']);
    await core.task({ title: 'Call mum', tags: ['calls', 'family'] });
    await store.openSettings('tags');
    await settle();
    store.settings.tagActions.select('calls');
    await settle();
    await store.runControl('tag.delete', { args: { tag: 'calls' } });
    await settle();
    expect(shows()).toEqual(['family', 'section']);

    await store.openSettings('properties');
    await settle();
    await store.run('property.create', { type: 'text' }); // the test's account has none: one made opens its panel
    await settle();
    const property = store.state.settings.selectedProperty!;
    expect(store.state.settings.phoneScreen).toBe('panel');
    await store.runControl('property.delete', { args: { id: property } });
    await settle();
    expect([store.state.settings.selectedProperty === property, store.state.settings.phoneScreen]).toEqual([
      false,
      'section',
    ]);
  });

  it('[UI-74] [UI-87] ↑ ↓ move a Settings list’s selection on the phone only on the list’s own screen (review F3 of 8e79ece)', async () => {
    const { store, settle } = await backStore();
    await store.openSettings('views');
    await settle();
    const first = store.state.settings.selectedViewsItem;
    const selected = () => [store.state.settings.selectedViewsItem === first, store.state.settings.phoneScreen];
    store.settings.selectViewsItem(first!);
    await settle();
    await store.runKey('ArrowDown'); // on its screen
    await settle();
    expect(selected()).toEqual([true, 'panel']);
    await store.run('app.back');
    await store.run('app.back');
    await settle();
    await store.runKey('ArrowDown'); // on the list of sections
    await settle();
    expect(selected()).toEqual([true, 'sections']);
  });

  it('[UI-87] Esc closes Settings whole from any of its screens, as on the desktop; a property just made opens its panel (D74)', async () => {
    const { store, history, settle } = await backStore();
    await store.openSettings('properties');
    await settle();
    await store.run('property.create', { type: 'text' });
    await settle();
    expect([store.state.settings.phoneScreen, history.depth()]).toEqual(['panel', 4]);
    await store.runKey('Escape');
    await settle();
    expect([store.state.screen, history.depth()]).toEqual(['list', 1]);
  });

  it('[UI-87] swipes faster than the queue: two in a row, one going back two entries, one while the app’s own step back is under way', async () => {
    const { store, history, settle } = await backStore();
    const openTask = async () => {
      await store.run('task.new', { title: 'Plan trip' });
      await store.run('detail.open');
      await settle();
    };
    await openTask();
    history.back();
    history.back(); // the second before the first's Back has run
    await settle();
    expect([store.phoneTop.value, history.depth()]).toEqual(['views', 0]);
    await store.openFromSidebar(store.state.views[0]!.id);
    await openTask();
    history.go(-2); // the browser's long-press back menu, two entries at once
    await settle();
    expect([store.phoneTop.value, history.depth()]).toEqual(['views', 0]);
    await store.openFromSidebar(store.state.views[0]!.id);
    await openTask();
    await store.runKey('Escape'); // closes the task's screen: the app steps back over its entry…
    history.back(); // …and the person swipes before the browser has answered
    await settle();
    expect([store.phoneTop.value, history.depth()]).toEqual(['views', 0]);
  });

  it('[UI-87] Back with nothing to close does nothing; a task’s screen gone with its “⋯” open takes the menu’s entry with it (review F1 of bd4ca3e)', async () => {
    const { store, history, settle } = await backStore();
    await store.run('view.showViews');
    await settle();
    await store.run('app.back');
    await settle();
    expect([store.phoneTop.value, history.depth(), history.left()]).toEqual(['views', 0, false]);
    await store.openFromSidebar(store.state.views[0]!.id);
    await store.run('task.new', { title: 'Plan trip' });
    await store.run('detail.open');
    store.menuShown('task', true);
    await settle();
    await store.run('pane.close'); // the menu's component goes without saying so
    await settle();
    expect([store.state.menu, history.depth()]).toEqual([null, 1]);
    await store.run('detail.open');
    store.menuShown('task', true);
    await store.run('help.filterSyntax'); // the pane becomes Help's: no task's screen, so no menu (review F8 of 0e36e30)
    await settle();
    expect(store.state.menu).toBeNull();
  });

  it('[UI-87] every menu goes when what it stands on goes or becomes another while it is open: the view’s “⋯” and a row’s with another view opened under them (R-293)', async () => {
    const { store, settle } = await backStore();
    await store.openFromSidebar(store.state.views[0]!.id);
    await store.run('task.new', { title: 'Plan trip' });
    await settle();
    type Menu = NonNullable<typeof store.state.menu>;
    // one way per menu for its surface to go; a new kind of menu fails to compile here until it has one
    const surfaceGoes: Record<Menu, { open: () => Promise<unknown>; go: () => Promise<unknown> }> = {
      task: { open: () => store.run('detail.open'), go: () => store.run('pane.close') }, // first: the task made is selected
      list: { open: async () => undefined, go: () => store.run('view.jump.2') }, // a sync deleting the view does the same: another opens
      row: { open: async () => undefined, go: () => store.run('view.jump.1') },
      view: { open: () => store.run('view.showViews'), go: () => store.run('view.jump.1') },
      trash: { open: () => store.run('trash.open'), go: () => store.run('view.jump.1') }, // a view in the Trash's place
    };
    for (const [menu, way] of Object.entries(surfaceGoes) as [Menu, (typeof surfaceGoes)[Menu]][]) {
      await way.open();
      await settle();
      store.menuShown(menu, true);
      await settle();
      expect(store.state.menu, menu).toBe(menu);
      await way.go();
      await settle();
      expect(store.state.menu, menu).toBeNull();
    }
  });

  it('[UI-87] a reload’s entries left over are gone back over; the desktop keeps none', async () => {
    const reloaded = await backStore({ depth: 3 });
    expect(reloaded.history.depth()).toBe(1);
    const desktop = await backStore({ phone: false });
    await desktop.store.run('settings.open');
    await desktop.settle();
    expect(desktop.history.depth()).toBe(0);
  });
});
