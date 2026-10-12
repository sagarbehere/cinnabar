import { INHERITABLE_FIELDS, parseFilter } from '@cinnabar/filter';
import { describe, expect, it } from 'vitest';
import { queryTasks } from './query';
import { DEFAULT_INHERITED, getSetting, inheritedFields, setSettingTx, weekStart } from './settings';
import { setInherited, setWeekStart } from './operations/settings';
import { inTx } from './tasks';
import { settingId } from './ids';
import { createTestCore, storedRows, type TestCore } from './testing';

const parse = async (t: TestCore, text: string) => {
  const r = parseFilter(text, (await t.schema()).filter);
  if (!r.ok) throw new Error(r.error.message);
  return r.filter;
};

describe('settings', () => {
  it('[PROP-17] the inheritable built-in fields and their defaults come from the field catalogue (ADR 020)', async () => {
    expect(Object.keys(DEFAULT_INHERITED)).toEqual([...INHERITABLE_FIELDS]);
    expect(DEFAULT_INHERITED).toEqual({ do_date: false, due_date: true, deadline: true, inbox: true, someday: true });
    expect(await inheritedFields(createTestCore().ctx)).toEqual(['due_date', 'deadline', 'inbox', 'someday']);
  });

  it('[DATA-31] each built-in field’s inheritance is its own row; a field with no row reads the old map, which is never written (ADR 084)', async () => {
    const t = createTestCore();
    await inTx(t.ctx, (tx) => setSettingTx(tx, t.ctx, 'inherited_fields', { do_date: true, inbox: false })); // as an older version wrote it
    expect(await inheritedFields(t.ctx)).toEqual(['do_date', 'due_date', 'deadline', 'someday']);
    await inTx(t.ctx, (tx) => setInherited(tx, t.ctx, { field: 'do_date', inherited: false }));
    await inTx(t.ctx, (tx) => setInherited(tx, t.ctx, { field: 'deadline', inherited: false }));
    expect(await inheritedFields(t.ctx)).toEqual(['due_date', 'someday']); // the rows win; inbox still reads the map
    expect(await getSetting(t.ctx, 'inherited_fields')).toEqual({ do_date: true, inbox: false });
    const ids = (await storedRows(t, 'setting')).map((r) => r.id).sort();
    expect(ids).toEqual(['inherited_fields', 'inherited:do_date', 'inherited:deadline'].map((k) => settingId(t.ctx, k)).sort());
  });

  it('[DATA-27] week start is a synced setting that filters use; its row id comes from the key', async () => {
    const t = createTestCore();
    expect(await weekStart(t.ctx)).toBe(1);
    await t.task({ title: 'sunday', do_date: '2026-09-27' });
    const thisWeek = await parse(t, 'do in this_week');
    expect((await queryTasks(t.ctx, await t.schema(), { filter: thisWeek })).map((r) => r.title)).toEqual(['sunday']); // Mon 21 – Sun 27
    await inTx(t.ctx, (tx) => setWeekStart(tx, t.ctx, { day: 7 }));
    expect(await getSetting(t.ctx, 'week_start')).toBe(7);
    expect((await storedRows(t, 'setting')).map((r) => r.id)).toEqual([settingId(t.ctx, 'week_start')]);
    // Weeks now start on Sunday 27, so Sunday is still in this week; Saturday 26 no longer is.
    await t.task({ title: 'saturday', do_date: '2026-09-26' });
    expect((await queryTasks(t.ctx, await t.schema(), { filter: thisWeek })).map((r) => r.title)).toEqual(['sunday']);
    await expect(inTx(t.ctx, (tx) => setWeekStart(tx, t.ctx, { day: 9 }))).rejects.toThrow(/1 \(Monday\) to 7 \(Sunday\)/);
  });
});
