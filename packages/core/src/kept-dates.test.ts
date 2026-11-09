import { beforeEach, describe, expect, it } from 'vitest';
import { asChanged } from './changed';
import { builtinViewId, settingId } from './ids';
import { maintenance } from './maintenance';
import { createView, updateView } from './operations/views';
import { renamePropertyKey } from './operations/properties';
import { propertyByKey } from './query';
import { inTx } from './tx';
import { chipDatesKey, viewsWithChipDates } from './settings';
import { addMockProperties, createTestCore, runOp, storedRows, writtenElsewhere, type TestCore } from './testing';
import { getView, loadViews, seedNewAccount } from './views';

// [PROP-28] ADR 201 decision 2, as amended: a chosen list from before the dates were chips reads with Due date and Deadline;
// nothing is written for it but a person's save of its chips, which writes the list as read and the view's mark.

let t: TestCore;
beforeEach(async () => {
  t = createTestCore();
  await seedNewAccount(t.ctx); // built-in views: on the default chips, unmarked, as every view an older build made
});

/** A view as a build before ADR 201 leaves it: chosen chips, a list without the dates, no mark. */
const olderChosen = async (key: string, list: readonly string[]) => {
  const id = builtinViewId(t.ctx, key);
  await writtenElsewhere(t, 'view', id, { chips: 'chosen', chip_props: JSON.stringify(list) });
  return id;
};
const stored = async (id: string) => (await storedRows(t, 'view', { id }))[0]?.chip_props;
const marked = async (id: string) => (await viewsWithChipDates(t.ctx, [id])).has(id);

describe('the dates kept on chosen lists (ADR 201 decision 2)', () => {
  it('[PROP-28] an unmarked chosen list reads with Due date and Deadline appended, each only if absent, by every reader; nothing is written, by a repair either', async () => {
    const today = await olderChosen('today', ['notes']);
    const upcoming = await olderChosen('upcoming', ['deadline', 'notes']);
    expect((await getView(t.ctx, today)).chip_props).toEqual(['notes', 'due_date', 'deadline']);
    const byId = new Map((await loadViews(t.ctx)).map((v) => [v.id, v.chip_props]));
    expect(byId.get(today)).toEqual(['notes', 'due_date', 'deadline']);
    expect(byId.get(upcoming)).toEqual(['deadline', 'notes', 'due_date']);
    const before = [await storedRows(t, 'view'), await storedRows(t, 'setting')];
    await maintenance(t.ctx);
    expect([await storedRows(t, 'view'), await storedRows(t, 'setting')]).toEqual(before);
  });

  it('[PROP-28] a save of its chips writes the list as read and the mark; a date removed then stays removed', async () => {
    const today = await olderChosen('today', ['notes']);
    await runOp(t, updateView, { id: today, view: asChanged({ chips: 'default' as const }) }); // the list's column not named: written as read
    expect(await stored(today)).toBe(JSON.stringify(['notes', 'due_date', 'deadline']));
    expect(await marked(today)).toBe(true);
    const [mark] = await storedRows(t, 'setting', { id: settingId(t.ctx, chipDatesKey(today)) });
    expect(mark).toMatchObject({ key: chipDatesKey(today), value: 'true' });
    await runOp(t, updateView, { id: today, view: asChanged({ chips: 'chosen' as const, chip_props: ['notes', 'deadline'] }) });
    expect((await getView(t.ctx, today)).chip_props).toEqual(['notes', 'deadline']);
  });

  it('[PROP-28] a rename writes neither the list nor a mark; a view this build makes is marked and read exactly', async () => {
    const today = await olderChosen('today', ['notes']);
    await runOp(t, updateView, { id: today, view: asChanged({ name: 'My day' }) });
    expect([await stored(today), await marked(today)]).toEqual([JSON.stringify(['notes']), false]);
    const made = await runOp(t, createView, { name: 'Calls', filter: { all: [] }, chips: 'chosen', chip_props: ['notes'], pinned: true });
    expect(await marked(made)).toBe(true);
    expect((await getView(t.ctx, made)).chip_props).toEqual(['notes']);
  });

  it('[PROP-28] review F1 of 0087342: a property rename rewrites the list as stored, without the dates it reads with, and marks nothing', async () => {
    await addMockProperties(t);
    const today = await olderChosen('today', ['estimate', 'notes']);
    const s = await t.schema();
    await inTx(t.ctx, async (tx) => void (await renamePropertyKey(tx, t.ctx, s, { id: propertyByKey(s, 'estimate', { flagged: true }).id, key: 'effort', confirmed: true })));
    expect([await stored(today), await marked(today)]).toEqual([JSON.stringify(['effort', 'notes']), false]);
    expect((await getView(t.ctx, today)).chip_props).toEqual(['effort', 'notes', 'due_date', 'deadline']);
  });

  it('[PROP-28] a view on the default chips reads its kept list as stored; an unreadable list gets nothing appended', async () => {
    const anytime = builtinViewId(t.ctx, 'anytime');
    await writtenElsewhere(t, 'view', anytime, { chip_props: JSON.stringify(['notes']) }); // default chips, a kept list
    expect((await getView(t.ctx, anytime)).chip_props).toEqual(['notes']);
    const upcoming = builtinViewId(t.ctx, 'upcoming');
    await writtenElsewhere(t, 'view', upcoming, { chips: 'chosen', chip_props: 'not json' }); // a newer version's form: needs repair
    const v = await getView(t.ctx, upcoming);
    expect([v.chip_props, v.unreadable]).toEqual([[], ['chip_props']]);
  });

  it('[PROP-28] review F1 of e39cbb6: a device holding a view’s list before its mark has arrived (a first sync) shows the dates and writes nothing; with the mark, the list reads exactly', async () => {
    const today = builtinViewId(t.ctx, 'today');
    await writtenElsewhere(t, 'view', today, { chips: 'chosen', chip_props: JSON.stringify(['notes']) }); // saved elsewhere without its dates
    expect((await getView(t.ctx, today)).chip_props).toEqual(['notes', 'due_date', 'deadline']); // the mark not yet here
    const before = await storedRows(t, 'view');
    await maintenance(t.ctx);
    expect(await storedRows(t, 'view')).toEqual(before);
    await writtenElsewhere(t, 'setting', settingId(t.ctx, chipDatesKey(today)), { key: chipDatesKey(today), value: 'true' }); // the mark arrives
    expect((await getView(t.ctx, today)).chip_props).toEqual(['notes']);
  });
});
