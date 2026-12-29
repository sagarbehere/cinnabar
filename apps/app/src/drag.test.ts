import { describe, expect, it } from 'vitest';
import { addDays } from '@cinnabar/filter';
import { ref } from 'vue';
import { readTask } from '@cinnabar/core/testing';
import { quotedTitle } from '@cinnabar/core';
import { inboxWith, priorityProperty, type TestStore } from './state/testing';
import type { Runner } from './runner';

type Store = TestStore['store'];

/** The Inbox with "Plan trip" (pinned as a view) and "Call mum", their rows loaded as the list does; views on raw SQL and on title text beside them. */
async function inboxWithPinned() {
  const t = await inboxWith(['Plan trip', 'Call mum']);
  const { ids } = t;
  await t.store.run('view.save', { view: { name: 'Raw', filter: { sql: "title LIKE 'P%'" } } });
  await t.store.run('view.save', {
    view: { name: 'Calls', filter: { field: 'title', op: 'contains', value: 'call' } },
  });
  await t.store.run('task.pinAsView', { groupId: null }, t.store.testing.on([ids[0]!]));
  await t.store.run('view.jump.1');
  await t.store.rowsInView(ids);
  return { ...t, ids };
}
const targetsByName = (store: Store) =>
  Object.fromEntries(store.state.views.map((v) => [v.name, store.state.drag!.targets[v.id]]));

describe('dragging in a view grouped by a choice property (ADR 212 (a))', () => {
  it('[VIEW-18] [TREE-06] every option’s heading is drawn while a task is dragged, and goes after; a drop on an empty one gives its value', async () => {
    const t = await inboxWith(['Plan trip', 'Call mum']);
    const priority = await priorityProperty(t);
    const [, p2, p3] = priority.options.map((o) => o.id);
    await t.store.run('view.save', {
      view: { name: 'By priority', filter: { all: [] }, group_by: { by: 'field', field: priority.key } },
    });
    await t.store.openFromSidebar(t.store.state.views.find((v) => v.name === 'By priority')!.id);
    const [trip, mum] = t.ids as [string, string];
    await t.store.run('task.setProperty', { id: priority.id, value: p2! }, t.store.testing.on([trip]));
    await t.store.testing.idle();
    await t.store.rowsInView([trip, mum]);
    const headings = () => t.store.listRows.value.flatMap((r) => (r.kind === 'group' ? [r.title] : []));
    expect(headings()).toEqual(['P2', 'No value']);
    t.store.testing.select(mum, 'replace');
    await t.store.testing.idle();
    t.store.startDrag(mum, 0, 0);
    await t.store.testing.idle();
    expect(headings()).toEqual(['P1', 'P2', 'P3', 'No value']);
    const p3At = t.store.listRows.value.findIndex((r) => r.kind === 'group' && r.group === p3);
    t.store.dragOver(0, 0, { gap: p3At, hovered: p3At, indent: 20 });
    await t.store.endDrag();
    await t.store.testing.idle();
    expect((await readTask(t.core, mum)).priority).toBe(p3);
    expect(headings()).toEqual(['P2', 'P3']); // the empty ones gone with the drag
  });
});

describe('ADR 229 decision 3: the hint says beforehand what the toast will say', () => {
  it('[UI-19] [TREE-06] between the rows of another priority’s group, the hint names the value the task takes; in its own, none', async () => {
    const t = await inboxWith(['Plan trip', 'Call mum']);
    const priority = await priorityProperty(t);
    const p2 = priority.options[1]!.id;
    await t.store.run('view.save', {
      view: { name: 'By priority', filter: { all: [] }, group_by: { by: 'field', field: priority.key } },
    });
    await t.store.openFromSidebar(t.store.state.views.find((v) => v.name === 'By priority')!.id);
    const [trip, mum] = t.ids as [string, string];
    await t.store.run('task.setProperty', { id: priority.id, value: p2 }, t.store.testing.on([trip]));
    await t.store.testing.idle();
    await t.store.rowsInView([trip, mum]);
    t.store.testing.select(mum, 'replace');
    await t.store.testing.idle();
    t.store.startDrag(mum, 0, 0);
    await t.store.testing.idle();
    const hint = () => t.store.dragView.value!.hint.map((h) => h.text);
    const at = (id: string) => t.store.listRows.value.findIndex((r) => r.kind === 'task' && r.id === id);
    t.store.dragOver(0, 0, { gap: at(trip), hovered: at(trip), indent: 20 }); // above Plan trip, in P2's rows
    expect(hint()).toContain('Priority → P2');
    t.store.dragOver(0, 0, { gap: at(mum) + 1, hovered: at(mum), indent: 20 }); // below itself, in its own group
    expect(hint().join(' ')).not.toContain('Priority');
    t.store.cancelDrag();
  });
  it('[UI-19] [PROP-17] the hint asks the drop’s rule with the task as loaded: one inheriting P1, dropped at the top level into “No value”, is cleared (under its parent it keeps P1: group-drop.test)', async () => {
    const t = await inboxWith(['Parent', 'Kid', 'Other']);
    const priority = await priorityProperty(t);
    const p1 = priority.options[0]!.id;
    await t.store.run('property.update', { id: priority.id, edit: { inherited: true } });
    const [parent, kid, other] = t.ids as [string, string, string];
    await t.store.run('task.setProperty', { id: priority.id, value: p1 }, t.store.testing.on([parent]));
    await t.store.run('task.indent', undefined, t.store.testing.on([kid])); // under Parent: inherits P1
    await t.store.run('view.save', {
      view: { name: 'By priority', filter: { all: [] }, group_by: { by: 'field', field: priority.key } },
    });
    await t.store.openFromSidebar(t.store.state.views.find((v) => v.name === 'By priority')!.id);
    await t.store.testing.idle();
    await t.store.rowsInView([parent, kid, other]);
    t.store.testing.select(kid, 'replace');
    await t.store.testing.idle();
    t.store.startDrag(kid, 0, 0);
    await t.store.testing.idle();
    const at = (id: string) => t.store.listRows.value.findIndex((r) => r.kind === 'task' && r.id === id);
    t.store.dragOver(0, 0, { gap: at(other), hovered: at(other), indent: 20 }); // into “No value”, at the top level
    expect(t.store.dragView.value!.hint.map((h) => h.text)).toContain('Priority cleared');
    t.store.cancelDrag();
  });
});

describe('dragging in a grouped view sorted by a field (ADR 212 point 13, B-176)', () => {
  it('[TREE-06] [VIEW-18] a drop on another priority’s row sets that priority alone: the task keeps its parent, the hint says so', async () => {
    const t = await inboxWith(['Project', 'Pay property tax', 'Dev task']);
    const priority = await priorityProperty(t);
    const [p1, p2, p3] = priority.options.map((o) => o.id) as [string, string, string];
    const [project, pay, dev] = t.ids as [string, string, string];
    await t.store.run('task.indent', undefined, t.store.testing.on([pay])); // under Project
    await t.store.run('task.setProperty', { id: priority.id, value: p2 }, t.store.testing.on([project]));
    await t.store.run('task.setProperty', { id: priority.id, value: p1 }, t.store.testing.on([pay]));
    await t.store.run('task.setProperty', { id: priority.id, value: p3 }, t.store.testing.on([dev]));
    await t.store.run('view.save', {
      view: {
        name: 'By priority',
        filter: { all: [] },
        group_by: { by: 'field', field: priority.key },
        sort: { kind: 'fields', fields: [{ field: 'title', dir: 'asc' }] },
      },
    });
    await t.store.openFromSidebar(t.store.state.views.find((v) => v.name === 'By priority')!.id);
    await t.store.testing.idle();
    await t.store.rowsInView([project, pay, dev]);
    expect((await readTask(t.core, pay)).parent_id).toBe(project);
    t.store.testing.select(pay, 'replace');
    await t.store.testing.idle();
    t.store.startDrag(pay, 0, 0);
    await t.store.testing.idle();
    const devAt = t.store.listRows.value.findIndex((r) => r.kind === 'task' && r.id === dev);
    t.store.dragOver(0, 0, { gap: devAt, hovered: devAt, indent: 20 });
    expect(t.store.dragView.value!.hint.map((h) => h.text).join(' ')).toContain('only its value changes');
    await t.store.endDrag();
    await t.store.testing.idle();
    const after = await readTask(t.core, pay);
    expect([after.priority, after.parent_id]).toEqual([p3, project]); // not nested under Dev task
  });
});

describe('dragging onto the sidebar (ADR 112)', () => {
  it('[UI-19] review F1 of 1508bd9: with the selection’s first task scrolled away, the views still judge it, loaded for the drag', async () => {
    const { store, core, ids } = await inboxWithPinned();
    store.testing.select(ids[1]!, 'replace'); // Call mum first, so the refresh keeps its row, not Plan trip's
    store.testing.select(ids[0]!, 'toggle');
    await store.testing.idle();
    await store.rowsInView([ids[1]!]); // Plan trip scrolled out of view
    await core.task({ title: 'Elsewhere' }); // a refresh, which drops the rows out of view
    await store.testing.idle();
    store.startDrag(ids[1]!, 0, 0);
    await store.testing.idle();
    expect(store.state.drag!.ids).toEqual(ids); // both dragged
    expect(targetsByName(store)['Plan trip']).toEqual({ ok: false, text: '' }); // judged on Plan trip, onto its own view (no targets at all before)
    expect(targetsByName(store).Today).toEqual({
      ok: true,
      text: 'Do date → Sun 27 Sep · out of the Inbox (for each of 2 tasks)',
    });
  });

  it('[UI-19] [DROP-05] each view says what a drop there would change; one that can’t take tasks, or this task, fades', async () => {
    const { store, ids } = await inboxWithPinned();
    store.startDrag(ids[1]!, 0, 0);
    await store.testing.idle(); // what it drags is decided in its turn
    expect(targetsByName(store)).toMatchObject({
      Inbox: { ok: true, text: 'Already in Inbox: nothing changes.' },
      Today: { ok: true, text: 'Do date → Sun 27 Sep · out of the Inbox' }, // [DROP-05] an Inbox task dropped on a view leaves the Inbox
      Logbook: { ok: true, text: 'Status → done · out of the Inbox' },
      'Plan trip': { ok: true },
      Raw: { ok: false, text: '' }, // [DROP-07] not a drop target
      Calls: { ok: false, text: '' }, // [DROP-07] not a drop target, though this task already matches it
    });
    store.cancelDrag();

    store.startDrag(ids[0]!, 0, 0); // its own view: under itself is no change that makes it match
    await store.testing.idle(); // what it drags is decided in its turn
    expect(targetsByName(store)['Plan trip']).toEqual({ ok: false, text: '' });
  });

  it('[UI-19] [DROP-05] several dragged tasks: the change is for each of them', async () => {
    const { store, ids } = await inboxWithPinned();
    store.testing.select(ids[0]!, 'replace');
    store.testing.select(ids[1]!, 'toggle');
    await store.testing.idle();
    store.startDrag(ids[1]!, 0, 0);
    await store.testing.idle(); // what it drags is decided in its turn
    expect(targetsByName(store).Today).toEqual({
      ok: true,
      text: 'Do date → Sun 27 Sep · out of the Inbox (for each of 2 tasks)',
    });
    expect(targetsByName(store)['Plan trip']).toEqual({ ok: false, text: '' }); // judged on the first dragged in list order: Plan trip, onto its own view
  });
});

describe('the drag as a gesture, its tasks decided in their turn (ADR 055, R-153)', () => {
  it('[UI-18] [DROP-01] with the queue busy, the drag starts and ends at once, and a drop on a view still lands once its turn comes', async () => {
    let post: Runner['post'] = () => undefined;
    const { store, core, ids } = await inboxWith(['Call mum'], { exposeQueue: (p) => (post = p) });
    await store.rowsInView(ids); // as the list does
    const today = store.state.views.find((v) => v.name === 'Today')!.id;
    let release = (): void => undefined;
    const held = new Promise<void>((r) => (release = r));
    post(() => held, 'Hold the queue'); // a synced refresh, say
    store.startDrag(ids[0]!, 0, 0);
    expect(store.state.drag?.ids).toEqual([ids[0]]); // drawn and holding the keys at once
    store.dragOver(10, 10, { viewId: today, x: 10, y: 10 });
    const dropped = store.endDrag();
    expect(store.state.drag).toBeNull(); // the keys are the list's again at once
    release();
    await dropped;
    await store.testing.idle();
    expect((await readTask(core, ids[0]!)).do_date).toBe(store.state.today);
  });

  it('[UI-18] [TREE-06] a point on the list chosen before the decision is judged for the tasks decided: two selected tasks are never dropped into one of them (R-153 review)', async () => {
    let post: Runner['post'] = () => undefined;
    const { store, core, ids } = await inboxWith(['A', 'B', 'C'], { exposeQueue: (p) => (post = p) });
    const [a, b] = ids as [string, string, string];
    await store.rowsInView(ids);
    await store.testing.select(a, 'replace');
    await store.testing.select(b, 'toggle');
    await store.testing.idle();
    let release = (): void => undefined;
    const held = new Promise<void>((r) => (release = r));
    post(() => held, 'Hold the queue');
    store.startDrag(a, 0, 0); // drawn at once, dragging A alone until its turn
    store.dragOver(20, 0, { gap: 2, hovered: 1, indent: 20 }); // one level in, below B: inside B, for A alone
    const dropped = store.endDrag();
    release();
    await dropped;
    await store.testing.idle();
    expect(store.state.toast?.message ?? '').not.toMatch(/onto itself/);
    expect([(await readTask(core, a)).parent_id, (await readTask(core, b)).parent_id]).not.toContain(b);
  });

  it('[UI-18] Esc before the decision leaves the selection as it was', async () => {
    let post: Runner['post'] = () => undefined;
    const { store, ids } = await inboxWith(['A', 'B'], { exposeQueue: (p) => (post = p) });
    await store.testing.select(ids[0]!, 'replace');
    await store.testing.idle();
    let release = (): void => undefined;
    const held = new Promise<void>((r) => (release = r));
    post(() => held, 'Hold the queue');
    store.startDrag(ids[1]!, 0, 0); // a row outside the selection: the decision would select it
    store.cancelDrag(); // Esc
    release();
    await store.testing.idle();
    expect([store.state.drag, store.state.selection]).toEqual([null, [ids[0]]]);
  });

  it('[UI-18] a drag from a row that is gone by its turn drags nothing', async () => {
    const { store } = await inboxWith(['Call mum']);
    store.startDrag('gone', 0, 0);
    await store.testing.idle();
    expect(store.state.drag).toBeNull();
  });
});

describe('[UI-86] the drag’s hint after a touch (D78)', () => {
  it('[UI-86] [UI-19] while the glyphs are hidden the hint keeps its words but loses its keys', async () => {
    const glyphs = ref(true);
    const { store, ids } = await inboxWith(['Plan trip', 'Call mum'], { keyGlyphs: () => glyphs.value });
    await store.rowsInView(ids);
    store.startDrag(ids[1]!, 0, 0);
    await store.testing.idle();
    const texts = () => store.dragView.value!.hint.map((h) => h.text);
    expect(texts()).toEqual([
      'Drop on a view to make the task match it',
      'faded views can’t infer a value',
      'Esc cancels',
    ]);
    glyphs.value = false;
    expect(texts()).toEqual(['Drop on a view to make the task match it', 'faded views can’t infer a value']);
    store.cancelDrag();
  });
});

describe('a finger’s drag on the phone (ADR 191)', () => {
  const phone = { arrangement: { phone: () => true, follow: () => undefined } };

  it('[UI-19] off the list the hint says to drop on the list: the phone’s views are a screen of their own', async () => {
    const { store, ids } = await inboxWith(['Plan trip', 'Call mum'], phone);
    await store.rowsInView(ids);
    store.startDrag(ids[1]!, 0, 0);
    await store.testing.idle();
    expect(store.dragView.value!.hint.map((h) => h.text)).toEqual(['Drop on the list to move the task', 'Esc cancels']);
    store.cancelDrag();
  });

  it('[UI-18] [UI-85] in the selection mode a drag of a row outside the selection moves that row alone and leaves the selection as it was', async () => {
    const { store, core, ids } = await inboxWith(['Plan trip', 'Call mum', 'Pack'], phone);
    await store.rowsInView(ids);
    await store.run('selection.start');
    store.testing.select(ids[0]!, 'toggle');
    await store.testing.idle();
    store.startDrag(ids[2]!, 0, 0); // Pack, not selected, dragged under Plan trip
    store.dragOver(20, 0, { gap: 1, hovered: 0, indent: 20 });
    await store.endDrag();
    await store.testing.idle();
    expect(store.state.selection).toEqual([ids[0]]);
    expect(store.state.selecting).toBe(true);
    expect((await readTask(core, ids[2]!)).parent_id).toBe(ids[0]);
    expect((await readTask(core, ids[1]!)).parent_id).toBeNull();
  });
});

describe('the drag’s hint names a task as text does ([CMD-30])', () => {
  it('[UI-18] [CMD-30] R-362: the new parent’s title is quoted and cut, as a toast names a task', async () => {
    const long = 'Plan the whole trip to the coast, with every booking';
    const { store, ids } = await inboxWith([long, 'Pack']);
    await store.rowsInView(ids);
    store.startDrag(ids[1]!, 0, 0);
    store.dragOver(20, 0, { gap: 1, hovered: 0, indent: 20 }); // one level in, below the long one: nested under it
    await store.testing.idle();
    expect(store.dragView.value!.hint.map((h) => h.text)).toContain(quotedTitle(long));
    expect(quotedTitle(long)).not.toBe(`“${long}”`); // cut
    store.cancelDrag();
  });
});

describe('dragging in a view grouped by a date (ADR 266)', () => {
  it('[TREE-06] [VIEW-18] a drop on another day’s row sets that day alone, the hint saying only its date changes', async () => {
    const t = await inboxWith([]);
    const today = t.core.ctx.clock.today();
    const [thu, fri] = [addDays(today, 3), addDays(today, 4)];
    const call = await t.core.task({ title: 'Go for a meal', do_date: thu, inbox: false });
    const invoice = await t.core.task({ title: 'Send invoice', do_date: fri, inbox: false });
    await t.store.run('view.save', {
      view: {
        name: 'By do date',
        filter: { all: [] },
        group_by: { by: 'field', field: 'do_date' },
        sort: { kind: 'fields', fields: [{ field: 'do_date', dir: 'asc' }] },
      },
    });
    await t.store.openFromSidebar(t.store.state.views.find((v) => v.name === 'By do date')!.id);
    await t.store.testing.idle();
    await t.store.rowsInView([call, invoice]);
    t.store.testing.select(invoice, 'replace');
    await t.store.testing.idle();
    t.store.startDrag(invoice, 0, 0);
    await t.store.testing.idle();
    const at = t.store.listRows.value.findIndex((r) => r.kind === 'task' && r.id === call);
    t.store.dragOver(0, 0, { gap: at, hovered: at, indent: 20 });
    expect(t.store.dragView.value!.hint.map((h) => h.text).join(' ')).toContain('only its date changes');
    await t.store.endDrag();
    await t.store.testing.idle();
    const after = await readTask(t.core, invoice);
    expect([after.do_date, after.parent_id]).toEqual([thu, null]); // Thursday's, not nested under the meal
  });
});
