import { DATE_FIELDS, DATE_GROUPS, type DateGroupColumns } from '@cinnabar/filter';
import fc from 'fast-check';
import type { Row } from '@cinnabar/storage';
import { beforeEach, describe, expect, it } from 'vitest';
import { instantFits, isInstant, zonedInstant } from './clock';
import { ownGroupOf } from './date-group';
import { ownValues } from './own-values';
import { queryTasks } from './query';
import {
  liveTasks,
  PROPERTY_ON_STORAGE_MS,
  testCore,
  writtenElsewhere,
  type ElsewhereWrite,
  type TestCore,
} from './testing';

// ADR 200 section E: how tasks_v reads a date's group (its time, zone and instant) on rows as a sync could leave them, read
// back through core's reads. Also on Evolu (`npm run test:evolu`), whose SQLite must run the same reads.

let t: TestCore;
beforeEach(async () => {
  t = await testCore();
});

const id = (name: string) => t.storage.idFromString(`date-groups ${name}`);
const task = (name: string, values: Row = {}): ElsewhereWrite => ({
  table: 'task',
  id: id(name),
  values: { title: name, status: 'open', order_key: 'a0', parent_id: null, ...values },
});
const byTitle = async () => Object.fromEntries((await liveTasks(t)).map((r) => [r.title, r]));
const ZONE = 'Europe/Stockholm';
const due = (date: string, time: string, zone = ZONE): Row => ({
  due_date: date,
  due_time: time,
  due_zone: zone,
  due_at: zonedInstant(date, time, zone),
});

describe('a date’s group in tasks_v (ADR 200)', () => {
  it('[DATA-45] a fixed time is read with its zone and instant, effective and own; the do time beside its date', async () => {
    await writtenElsewhere(t, [task('a', { ...due('2026-11-09', '17:00'), do_date: '2026-11-08', do_time: '09:30' })]);
    expect((await byTitle()).a).toMatchObject({
      due_date: '2026-11-09',
      due_time: '17:00',
      due_zone: ZONE,
      due_at: '2026-11-09T16:00:00.000Z',
      due_time__own: '17:00',
      due_zone__own: ZONE,
      due_at__own: '2026-11-09T16:00:00.000Z',
      do_time: '09:30',
      do_time__own: '09:30',
      deadline_at: null,
      deadline_time: null,
    });
    // What the task holds itself, as quick entry's values: each time with its date.
    expect(ownValues((await byTitle()).a as never, await t.schema())).toMatchObject({
      due_date: '2026-11-09',
      due_time: '17:00',
      do_date: '2026-11-08',
      do_time: '09:30',
    });
  });

  it('[DATA-45] a group inherits whole: a subtask’s own untimed date hides its parent’s time, on both walks (B-51)', async () => {
    await writtenElsewhere(t, [
      task('parent', due('2026-11-09', '17:00')),
      task('follows', { parent_id: id('parent') }),
      task('own date', { parent_id: id('parent'), due_date: '2026-11-10' }),
      task('below', { parent_id: id('follows') }),
    ]);
    const parentAt = '2026-11-09T16:00:00.000Z';
    const expected = {
      follows: {
        due_date: '2026-11-09',
        due_at: parentAt,
        due_time: '17:00',
        due_zone: ZONE,
        due_at__own: null,
        due_time__own: null,
      },
      'own date': { due_date: '2026-11-10', due_at: null, due_time: null, due_zone: null },
      below: { due_date: '2026-11-09', due_at: parentAt, due_time: '17:00', due_zone: ZONE },
    };
    const down = await byTitle();
    const s = await t.schema();
    const up = Object.fromEntries(
      (await queryTasks(t.ctx, s, { ids: [id('follows'), id('own date'), id('below')] })).map((r) => [r.title, r]),
    );
    for (const [title, values] of Object.entries(expected)) {
      expect(down[title], `${title}, walked down`).toMatchObject(values);
      expect(up[title], `${title}, walked up`).toMatchObject(values);
    }
  });

  it('[DATA-45] [DATA-43] a time without its date, or with one that isn’t a date, reads as no time; the date stays', async () => {
    await writtenElsewhere(t, [
      task('no date', { due_time: '17:00', due_zone: ZONE, due_at: '2026-11-09T16:00:00.000Z', do_time: '09:30' }),
      task('bad date', { ...due('2026-11-09', '17:00'), due_date: '2026-11-31' }),
      task('bad time', { ...due('2026-11-09', '17:00'), due_time: '25:00' }),
      task('no zone', { ...due('2026-11-09', '17:00'), due_zone: null }),
    ]);
    const rows = await byTitle();
    for (const title of ['no date', 'bad date', 'bad time', 'no zone'])
      expect(rows[title], title).toMatchObject({ due_at: null, due_time: null, due_zone: null });
    expect(rows['no date']).toMatchObject({ do_time: null, due_date: null });
    expect(rows['bad time']).toMatchObject({ due_date: '2026-11-09' });
  });

  it('[DATA-50] an instant that doesn’t fit its date and time (an older build moved the date alone) reads as no time', async () => {
    await writtenElsewhere(t, [task('moved', { ...due('2026-11-09', '17:00'), due_date: '2026-11-08' })]);
    expect((await byTitle()).moved).toMatchObject({ due_date: '2026-11-08', due_at: null, due_time: null });
  });

  it(
    '[DATA-50] the projection reads an instant exactly as isInstant and instantFits do, near misses included',
    async () => {
      const date = fc.constantFrom('2026-11-09', '2026-03-29', '2026-02-28', '2028-02-29');
      const time = fc.constantFrom('00:00', '02:30', '17:00', '23:59');
      const shift = fc.integer({ min: -16 * 3600, max: 14 * 3600 }).map((s) => s * 1000 + (s % 7 === 0 ? 999 : 0));
      const junk = fc.constantFrom(
        '2026-02-29T05:00:00.000Z',
        '2026-11-09T24:00:00.000Z',
        '2026-11-09T16:00:00Z',
        '2026-11-09 16:00:00.000Z',
        '2026-11-09T16:00:00.000+01:00',
        '',
        'soon',
      );
      await writtenElsewhere(t, [task('one')]);
      await fc.assert(
        fc.asyncProperty(date, time, fc.oneof(shift, junk), async (d, tm, at) => {
          const stored = typeof at === 'number' ? new Date(Date.parse(`${d}T${tm}:00.000Z`) + at).toISOString() : at;
          await writtenElsewhere(t, [
            { table: 'task', id: id('one'), values: { due_date: d, due_time: tm, due_zone: ZONE, due_at: stored } },
          ]);
          const reads = isInstant(stored) && instantFits(stored, d, tm);
          const row = (await byTitle()).one;
          expect(row).toMatchObject({ due_at: reads ? stored : null, due_time: reads ? tm : null });
        }),
        { numRuns: 200 },
      );
    },
    PROPERTY_ON_STORAGE_MS,
  );

  it(
    '[DATA-45] core’s reader of a stored group agrees with the projection’s, for every date group and near misses in each column (R-379)',
    async () => {
      // Numbers too (sync stores any value; review F2 of e5042c5), but not as a zone: the stand-in's TEXT affinity turns one into text, which Evolu keeps a number.
      const date = fc.constantFrom(
        '2026-11-09',
        '2026-03-29',
        '2026-02-30',
        '0099-12-31',
        '0100-01-01',
        'soon',
        '',
        null,
        20261109,
      );
      const time = fc.constantFrom('00:00', '17:00', '23:59', '24:00', '9:30', '', null, 1700);
      const zone = fc.constantFrom(ZONE, 'Mars/Olympus', '', ' ', null);
      const at = fc.oneof(
        fc.constantFrom('2026-11-09T16:00:00.000Z', '2026-11-09T24:00:00.000Z', '2026-11-09 16:00', '', null),
        fc
          .integer({ min: -16, max: 14 })
          .map((h) => new Date(Date.parse('2026-11-09T17:00:00.000Z') + h * 3_600_000).toISOString()),
      );
      await writtenElsewhere(t, [task('one')]);
      await fc.assert(
        fc.asyncProperty(fc.constantFrom(...DATE_FIELDS), date, time, zone, at, async (field, d, tm, z, stored) => {
          const g: DateGroupColumns = DATE_GROUPS[field];
          const values: Row = { [field]: d, [g.time]: tm, ...('at' in g ? { [g.zone]: z, [g.at]: stored } : {}) };
          await writtenElsewhere(t, [{ table: 'task', id: id('one'), values }]);
          const row = (await byTitle()).one as Record<string, unknown>;
          const own = ownGroupOf(field, values);
          expect([own.date, own.time, own.zone], JSON.stringify(values)).toEqual([
            row[`${field}__own`] ?? null,
            row[`${g.time}__own`],
            'at' in g ? row[`${g.zone}__own`] : null,
          ]);
        }),
        { numRuns: 300 },
      );
    },
    PROPERTY_ON_STORAGE_MS,
  );

  it('[DATA-45] a series’ count and a copy’s columns read tolerantly: a count that isn’t an integer ≥ 0 reads as 0', async () => {
    // arch-exception(done-copy-by-hand): a reader's test: a copy's columns written as another device might, junk among them, to read tolerantly
    await writtenElsewhere(t, [
      task('series', { repeat_done: 3 }),
      task('copy', { repeat_of: id('series'), repeat_date: '2026-11-09', copy_of: id('series') }),
      // Junk both adapters keep as written (the stand-in's TEXT affinity would turn a number in `repeat_of` into text).
      ...[-1, 2.5, 'x'].map((v, i) => task(`bad ${i}`, { repeat_done: v, repeat_date: '9 Nov' })),
    ]);
    const rows = await byTitle();
    expect(rows.series).toMatchObject({ repeat_done: 3, repeat_of: null });
    expect(rows.copy).toMatchObject({
      repeat_done: 0,
      repeat_of: id('series'),
      repeat_date: '2026-11-09',
      copy_of: id('series'),
    });
    for (const i of [0, 1, 2])
      expect(rows[`bad ${i}`]).toMatchObject({ repeat_done: 0, repeat_of: null, repeat_date: null });
  });
});
