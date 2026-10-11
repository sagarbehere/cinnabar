import { INHERITABLE_FIELDS, parseFilter } from '@cinnabar/filter';
import { describe, expect, it } from 'vitest';
import { queryTasks } from './query';
import { DEFAULT_INHERITED, getSetting, inheritedFields, weekStart } from './settings';
import { setWeekStart } from './operations/settings';
import { inTx } from './tasks';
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

  it('[DATA-27] week start is a synced setting that filters use; its row id comes from the key', async () => {
    const t = createTestCore();
    expect(await weekStart(t.ctx)).toBe(1);
    await t.task({ title: 'sunday', do_date: '2026-09-27' });
    const thisWeek = await parse(t, 'do in this_week');
    expect((await queryTasks(t.ctx, await t.schema(), { filter: thisWeek })).map((r) => r.title)).toEqual(['sunday']); // Mon 21 – Sun 27
    await inTx(t.ctx, (tx) => setWeekStart(tx, t.ctx, { day: 7 }));
    expect(await getSetting(t.ctx, 'week_start')).toBe(7);
    expect((await storedRows(t, 'setting')).map((r) => r.id)).toEqual([t.storage.idFromString('setting:week_start')]);
    // Weeks now start on Sunday 27, so Sunday is still in this week; Saturday 26 no longer is.
    await t.task({ title: 'saturday', do_date: '2026-09-26' });
    expect((await queryTasks(t.ctx, await t.schema(), { filter: thisWeek })).map((r) => r.title)).toEqual(['sunday']);
    await expect(inTx(t.ctx, (tx) => setWeekStart(tx, t.ctx, { day: 9 }))).rejects.toThrow(/1 \(Monday\) to 7 \(Sunday\)/);
  });
});
