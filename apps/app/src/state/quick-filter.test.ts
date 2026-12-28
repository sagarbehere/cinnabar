import { readTask } from '@cinnabar/core/testing';
import { describe, expect, it } from 'vitest';
import { createTestStore, jumpTo } from './testing';

const TASKS = [{ title: 'Plan trip', tags: ['travel'] }, { title: 'Call mum' }];
/** All tasks (the Inbox leaves out tagged tasks), with "Plan trip" tagged #travel and "Call mum". */
async function allTasks(options: { answersLater?: boolean } = {}) {
  const t = await createTestStore(options);
  await jumpTo(t.store, 'All tasks');
  const ids = new Map<string, string>();
  for (const task of TASKS) ids.set(await t.core.task(task), task.title);
  await t.store.testing.idle();
  const titles = () => t.store.state.outline.map((i) => ids.get(i.id)).sort();
  return { ...t, titles, idOf: (title: string) => [...ids].find(([, x]) => x === title)![0] };
}

describe('the quick filter (ADR 112)', () => {
  it('[UI-59] F opens it with the cursor in its field; F again puts the cursor back, keeping the text', async () => {
    const { store } = await allTasks();
    await store.run('view.quickFilter');
    expect(store.state.quick).toEqual({ text: '', applied: null, note: null, focus: 1 });
    await store.quick.type('#travel');
    await store.run('view.quickFilter');
    expect(store.state.quick).toMatchObject({ text: '#travel', focus: 2 });
  });

  it('[UI-59] typing narrows the list (awaited); half-typed text keeps the last filter that parsed and says why; words search titles; clearing shows all', async () => {
    const { store, titles, faults } = await allTasks({ answersLater: true });
    await store.run('view.quickFilter');
    await store.quick.type('#travel');
    expect(titles()).toEqual(['Plan trip']);
    expect(store.state.quick).toMatchObject({
      applied: { field: 'tags', op: 'contains', value: 'travel' },
      note: null,
    });
    expect(store.countText.value).toBe('1 of 2 shown');

    await store.quick.type('#travel &');
    expect(store.state.quick).toMatchObject({
      text: '#travel &',
      applied: { value: 'travel' },
      note: { text: expect.stringMatching(/^Not a filter yet: /), offersSyntax: true }, // why, after it ([UI-86])
    });
    expect(titles()).toEqual(['Plan trip']);

    await store.quick.type('call');
    expect(store.state.quick?.note).toEqual({ text: 'Titles containing “call”', offersSyntax: false });
    expect(titles()).toEqual(['Call mum']);

    await store.quick.type('');
    expect(store.state.quick).toMatchObject({ applied: null, note: null });
    expect(titles()).toEqual(['Call mum', 'Plan trip']);
    expect(faults).toEqual([]);
  });

  it('[UI-59] typing while it is closed does nothing', async () => {
    const { store, titles } = await allTasks();
    await store.quick.type('#travel');
    expect(store.state.quick).toBeNull();
    expect(titles()).toEqual(['Call mum', 'Plan trip']);
  });

  it('[UI-59] closing it shows the whole view again; closing it when closed does nothing', async () => {
    const { store, titles } = await allTasks({ answersLater: true });
    await store.run('view.quickFilter');
    await store.quick.type('#travel');
    await store.quick.close();
    expect(store.state.quick).toBeNull();
    expect(titles()).toEqual(['Call mum', 'Plan trip']);
    expect(store.countText.value).toBe('2 tasks');
    await store.quick.close();
    expect([store.state.quick, store.state.toast]).toEqual([null, null]);
  });

  it('[CMD-28] a key pressed before F’s turn was typed for its field: it is dropped, not run on the list', async () => {
    const { store, core, idOf } = await allTasks();
    const id = idOf('Call mum');
    store.testing.select(id, 'replace');
    await store.testing.idle();
    await Promise.all([store.runKey('F'), store.runKey('X')]);
    expect(store.state.quick).not.toBeNull();
    expect((await readTask(core, id)).status).toBe('open');

    await store.quick.close();
    await store.runKey('X'); // pressed after it closed: a shortcut again
    expect((await readTask(core, id)).status).toBe('done');
  });

  it('[UI-59] Save as view opens the editor on a new view: both filters, the view’s settings, named for both, in the sidebar', async () => {
    const { store } = await allTasks();
    await store.run('view.unpin'); // so the new view's pin is its own
    await store.run('view.quickFilter');
    await store.quick.type(' #travel ');
    await store.run('view.saveQuickFilter');
    expect(store.state.screen).toBe('editor');
    expect(store.testing.view.value?.drop_rules).not.toEqual([]); // All tasks's own go to the Inbox ([VIEW-15]); the new view starts with none
    expect(store.editorSession.value?.state.rules).toEqual([]);
    const draft = store.editorSession.value?.state.draft;
    expect(draft).toMatchObject({
      name: 'All tasks · #travel',
      pinned: true,
      /* [VIEW-16] though All tasks is unpinned */ sort: store.testing.view.value?.sort,
      hierarchy_mode: store.testing.view.value?.hierarchy_mode,
    });
    expect(draft?.filter).toEqual({
      all: [store.testing.view.value?.filter, { field: 'tags', op: 'contains', value: 'travel' }],
    });
  });

  it('[UI-66] a tag’s tasks from the list: All tasks, quick-filtered to the tag, done tasks included; the pane closes and the keys stay with the list', async () => {
    const { store, core, titles, idOf } = await allTasks();
    const done = await core.task({ title: 'Pack bags', tags: ['travel'] });
    await store.run('task.toggleComplete', undefined, store.testing.on([done]));
    await jumpTo(store, 'Inbox'); // another view, its task's details open there
    store.testing.select(idOf('Call mum'), 'replace');
    await store.testing.idle();
    await store.run('detail.open');
    expect(store.state.detailOpen).toBe(true);
    await store.run('tag.show', { tag: 'travel' });
    expect([store.state.screen, store.testing.view.value?.name, store.state.detailOpen]).toEqual([
      'list',
      'All tasks',
      false,
    ]);
    expect(store.state.quick).toMatchObject({ text: '#travel', applied: { value: 'travel' }, focus: 0 });
    expect(titles()).toEqual(['Plan trip', undefined]); // and the done one, Pack bags
    expect(store.state.outline.map((i) => i.id)).toContain(done);

    await store.run('view.quickFilter'); // the field takes the focus
    await store.run('tag.show', { tag: 'travel' }); // already on All tasks: the view isn't opened again, so the bar stays as it was
    expect(store.state.quick?.focus).toBe(1);
  });

  it('[UI-66] [UI-65] a tag’s tasks from Settings → Tags: its Show runs in place, then the list takes Settings’ place', async () => {
    const { store, titles } = await allTasks();
    await store.openSettings('tags');
    await store.run('tag.show', { tag: 'travel' });
    expect([store.state.screen, store.testing.view.value?.name]).toEqual(['list', 'All tasks']);
    expect(titles()).toEqual(['Plan trip']);
  });

  it('[UI-66] [UI-63] a Trash row clicked while an Esc was queued is selected after the Trash closed: a tag’s tasks clear it', async () => {
    const { store, core } = await allTasks();
    await store.run('task.delete', undefined, store.testing.on([await core.task({ title: 'Old note' })]));
    await store.run('trash.open');
    const esc = store.runKey('Escape');
    store.trashActions.select(store.state.trash.items[0]!.id); // queued behind the Esc
    await esc;
    await store.testing.idle();
    expect([store.state.screen, store.state.trash.selected]).toEqual(['list', expect.any(String)]);
    await store.run('tag.show', { tag: 'travel' });
    expect(store.state.trash.selected).toBeNull();
  });

  it('[UI-66] with All tasks deleted, the open view is filtered; a field already focused keeps its count', async () => {
    const { store, core } = await allTasks();
    await store.run('view.delete'); // All tasks
    await jumpTo(store, 'Anytime');
    const anytime = store.testing.view.value?.id;
    await core.task({ title: 'Read book', tags: ['travel'] });
    await store.testing.idle();
    await store.run('view.quickFilter');
    await store.run('tag.show', { tag: 'travel' });
    expect(store.testing.view.value?.id).toBe(anytime);
    expect(store.state.quick).toMatchObject({ text: '#travel', focus: 1 });
  });
});
