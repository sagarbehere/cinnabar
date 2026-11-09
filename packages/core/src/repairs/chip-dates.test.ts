import { beforeEach, describe, expect, it } from 'vitest';
import { asChanged } from '../changed';
import { builtinViewId } from '../ids';
import { maintenance, repairToast } from '../maintenance';
import { createView, updateView } from '../operations/views';
import { chipDatesKey, viewsWithChipDates } from '../settings';
import { createTestCore, runOp, storedRows, writtenElsewhere, type TestCore } from '../testing';
import { getView, seedNewAccount } from '../views';
import { settingId } from '../ids';

// [PROP-27] ADR 201 decision 2: a chosen chip list from before the dates were chips gets Due date and Deadline once, by a mark per view.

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
const listOf = async (id: string) => (await getView(t.ctx, id)).chip_props;
const marked = async (ids: readonly string[]) => [...(await viewsWithChipDates(t.ctx, ids))].sort();

describe('the dates kept on chosen lists', () => {
  it('[PROP-27] a chosen list without a mark gets Due date and Deadline appended, each only if absent, and its mark, with no toast; once', async () => {
    const today = await olderChosen('today', ['notes']);
    const upcoming = await olderChosen('upcoming', ['deadline', 'notes']);
    const report = await maintenance(t.ctx);
    expect(report.chipDates).toEqual([today, upcoming].sort());
    expect(await listOf(today)).toEqual(['notes', 'due_date', 'deadline']);
    expect(await listOf(upcoming)).toEqual(['deadline', 'notes', 'due_date']);
    expect(await marked([today, upcoming])).toEqual([today, upcoming].sort());
    expect(repairToast(report)).toBeNull();
    expect((await maintenance(t.ctx)).chipDates).toEqual([]); // once
  });

  it('[PROP-27] a date removed after the mark stays removed; a view on the default chips, or whose list can’t be read, is left as it is, unmarked', async () => {
    const today = await olderChosen('today', ['notes']);
    await maintenance(t.ctx);
    await runOp(t, updateView, { id: today, view: asChanged({ chip_props: ['notes', 'deadline'] }) });
    const anytime = builtinViewId(t.ctx, 'anytime'); // default chips
    const upcoming = builtinViewId(t.ctx, 'upcoming');
    await writtenElsewhere(t, 'view', upcoming, { chips: 'chosen', chip_props: 'not json' }); // a newer version's form: needs repair
    expect((await maintenance(t.ctx)).chipDates).toEqual([]);
    expect(await listOf(today)).toEqual(['notes', 'deadline']);
    expect(await marked([anytime, upcoming])).toEqual([]);
    const [raw] = await storedRows(t, 'view', { id: upcoming });
    expect(raw?.chip_props).toBe('not json');
  });

  it('[PROP-27] a view this build creates, or whose chips it saves, is marked in the same step; a save of anything else marks nothing', async () => {
    const made = await runOp(t, createView, { name: 'Calls', filter: { all: [] }, chips: 'chosen', chip_props: ['notes'], pinned: true });
    expect(await marked([made])).toEqual([made]);
    expect((await maintenance(t.ctx)).chipDates).toEqual([]);
    expect(await listOf(made)).toEqual(['notes']); // the person's own list: no date added

    const today = await olderChosen('today', ['notes']);
    await runOp(t, updateView, { id: today, view: asChanged({ name: 'My day' }) });
    expect(await marked([today])).toEqual([]); // a rename isn't a save of its chips: rewritten as it arrived
    const upcoming = await olderChosen('upcoming', ['notes']);
    await runOp(t, updateView, { id: upcoming, view: asChanged({ chips: 'chosen' as const }) });
    expect(await marked([upcoming])).toEqual([upcoming]);
    expect((await maintenance(t.ctx)).chipDates).toEqual([today]);
    expect(await listOf(upcoming)).toEqual(['notes']);
  });

  it('[PROP-27] the mark is one setting row per view, a yes', async () => {
    const today = await olderChosen('today', []);
    await maintenance(t.ctx);
    const [row] = await storedRows(t, 'setting', { id: settingId(t.ctx, chipDatesKey(today)) });
    expect(row).toMatchObject({ key: chipDatesKey(today), value: 'true' });
    expect(await listOf(today)).toEqual(['due_date', 'deadline']); // an empty chosen list showed the dates too
  });
});
