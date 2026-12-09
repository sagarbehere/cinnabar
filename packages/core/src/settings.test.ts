import { asPropId, CHIP_FIELDS, INHERITABLE_FIELDS, parseFilter } from '@cinnabar/filter';
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { currentZoneName } from './clock';
import { loadSchema, queryTasks } from './query';
import {
  chipKey,
  HOME_TIME_ZONE_SETTING,
  homeTimeZone,
  OWN_SETTING_KEYS,
  DEFAULT_INHERITED,
  inheritedFields,
  inheritedKey,
  P_PROPERTY_SETTING,
  readSetting,
  setSettingTx,
  settingProblem,
  TIME_FORMAT_SETTING,
  timeFormat,
  UNBOUND,
  weekStart,
  WEEK_START_SETTING,
  type SettingKey,
  workdayKey,
  workdays,
  workdaysOf,
} from './settings';
import {
  setBuiltinChip,
  setHomeTimeZone,
  setInherited,
  setMorningTime,
  setPProperty,
  setTimeFormat,
  setWeekStart,
  setWorkday,
} from './operations/settings';
import { WEEKDAYS } from './repeat-rule';
import { renamePropertyKey, deleteProperty } from './operations/properties';
import { propertyForP } from './property-for-p';
import { inTx } from './tx';
import { seedNewAccount } from './views';
import { settingId } from './ids';
import { addMockProperties, createTestCore, storedRows, writtenElsewhere, type TestCore } from './testing';
import { FIXTURE_TODAY } from '@cinnabar/filter/testing';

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

  it('[DATA-31] each built-in field’s inheritance is its own row; a field with no row has its default (ADR 084, ADR 090)', async () => {
    const t = createTestCore();
    await inTx(t.ctx, (tx) => setInherited(tx, t.ctx, { field: 'do_date', inherited: true }));
    await inTx(t.ctx, (tx) => setInherited(tx, t.ctx, { field: 'deadline', inherited: false }));
    expect(await inheritedFields(t.ctx)).toEqual(['do_date', 'due_date', 'inbox', 'someday']);
    const ids = (await storedRows(t, 'setting')).map((r) => r.id).sort();
    expect(ids).toEqual(['inherited:do_date', 'inherited:deadline'].map((k) => settingId(t.ctx, k)).sort());
  });

  it('[PROP-13] a built-in field’s default chip is its own row (ADR 190, ADR 201); with none, the catalogue’s default: Notes, Repeats, Due and Deadline on, Do off', async () => {
    const t = createTestCore();
    const shown = async () => (await t.schema()).builtinChips.map((c) => [c.key, c.show_as_chip, c.builtin]);
    expect(await shown()).toEqual([
      ['notes', true, 'icon'],
      ['do_date', false, 'date'],
      ['due_date', true, 'date'],
      ['deadline', true, 'date'],
      ['repeats', true, 'icon'],
    ]);
    await inTx(t.ctx, (tx) => setBuiltinChip(tx, t.ctx, { field: 'notes', chip: false }));
    await inTx(t.ctx, (tx) => setBuiltinChip(tx, t.ctx, { field: 'do_date', chip: true }));
    expect(await shown()).toEqual([
      ['notes', false, 'icon'],
      ['do_date', true, 'date'],
      ['due_date', true, 'date'],
      ['deadline', true, 'date'],
      ['repeats', true, 'icon'],
    ]);
    expect((await storedRows(t, 'setting')).map((r) => r.id).sort()).toEqual(
      [settingId(t.ctx, 'chip:notes'), settingId(t.ctx, 'chip:do_date')].sort(),
    );
    await expect(inTx(t.ctx, (tx) => setBuiltinChip(tx, t.ctx, { field: 'title', chip: true }))).rejects.toThrow(
      'title can’t be a chip.',
    );
    await expect(inTx(t.ctx, (tx) => setBuiltinChip(tx, t.ctx, { field: 'toString', chip: true }))).rejects.toThrow(
      'toString can’t be a chip.',
    ); // a prototype key (R-149)
  });

  it('[UI-98] the time format is a synced setting, 24-hour until set; the schema reads it, and only the two forms are written', async () => {
    const t = createTestCore();
    expect((await t.schema()).timeFormat).toBe('24h');
    await inTx(t.ctx, (tx) => setTimeFormat(tx, t.ctx, { format: '12h' }));
    expect((await t.schema()).timeFormat).toBe('12h');
    expect((await storedRows(t, 'setting')).map((r) => [r.id, r.value])).toEqual([
      [settingId(t.ctx, 'time_format'), '"12h"'],
    ]);
    await expect(inTx(t.ctx, (tx) => setTimeFormat(tx, t.ctx, { format: '12 hour' }))).rejects.toThrow(
      'The time format is 24h or 12h.',
    );
  });

  it('[UI-106] the morning summary’s time is a synced setting, 09:00 until set; the schema reads it, and only a time of day is written', async () => {
    const t = createTestCore();
    expect((await t.schema()).morningTime).toBe('09:00');
    await inTx(t.ctx, (tx) => setMorningTime(tx, t.ctx, { time: '07:30' }));
    expect((await t.schema()).morningTime).toBe('07:30');
    expect((await storedRows(t, 'setting')).map((r) => [r.id, r.value])).toEqual([
      [settingId(t.ctx, 'morning_time'), '"07:30"'],
    ]);
    await expect(inTx(t.ctx, (tx) => setMorningTime(tx, t.ctx, { time: '7:30am' }))).rejects.toThrow(
      'The morning summary’s time is a time of day, HH:MM.',
    );
  });

  it('[DATA-42] the home time zone is a synced setting, unset until chosen; the schema reads it, and only a zone this device knows is written', async () => {
    const t = createTestCore();
    expect((await t.schema()).homeTimeZone).toBeNull();
    await inTx(t.ctx, (tx) => setHomeTimeZone(tx, t.ctx, { zone: 'Asia/Kolkata' }));
    expect((await t.schema()).homeTimeZone).toBe('Asia/Kolkata');
    expect((await storedRows(t, 'setting')).map((r) => [r.id, r.value])).toEqual([
      [settingId(t.ctx, 'home_time_zone'), '"Asia/Kolkata"'],
    ]);
    for (const zone of ['Mars/Base', '+05:30', 'utc', 'asia/kolkata', ''])
      await expect(
        inTx(t.ctx, (tx) => setHomeTimeZone(tx, t.ctx, { zone })),
        zone,
      ).rejects.toThrow('The home time zone is a time zone this device knows, such as Asia/Kolkata.');
    expect(await homeTimeZone(t.ctx)).toBe('Asia/Kolkata');
  });

  it('[DATA-42] the home time zone is written by its current name, however a platform names it, and read so however it was stored', async () => {
    const t = createTestCore();
    await inTx(t.ctx, (tx) => setHomeTimeZone(tx, t.ctx, { zone: 'Asia/Calcutta' })); // Chromium's name for it
    expect(await homeTimeZone(t.ctx)).toBe('Asia/Kolkata');
    const fresh = createTestCore();
    await seedNewAccount({ ...fresh.ctx, clock: { ...fresh.ctx.clock, timeZone: 'Europe/Kiev' } });
    expect(await homeTimeZone(fresh.ctx)).toBe('Europe/Kyiv');
    // stored by its older name (an import's row, an earlier build's): read by its current one, nothing written
    const imported = createTestCore();
    await writtenElsewhere(imported, 'setting', settingId(imported.ctx, 'home_time_zone'), {
      key: 'home_time_zone',
      value: JSON.stringify('Asia/Calcutta'),
      isDeleted: 0,
    });
    expect(await homeTimeZone(imported.ctx)).toBe('Asia/Kolkata');
    expect((await imported.schema()).homeTimeZone).toBe('Asia/Kolkata');
    expect((await storedRows(imported, 'setting')).map((r) => r.value)).toEqual(['"Asia/Calcutta"']);
  });

  it('[DATA-42] a new account starts with this device’s zone; one the setting’s check refuses is left unset, and said', async () => {
    const t = createTestCore();
    const kolkata = { ...t.ctx, clock: { ...t.ctx.clock, timeZone: 'Asia/Kolkata' } };
    await seedNewAccount(kolkata);
    expect(await homeTimeZone(t.ctx)).toBe('Asia/Kolkata');

    const other = createTestCore();
    other.warnings.length = 0;
    await seedNewAccount({ ...other.ctx, clock: { ...other.ctx.clock, timeZone: 'Etc/Unknown' } });
    expect(await homeTimeZone(other.ctx)).toBeNull();
    expect(await storedRows(other, 'setting')).toEqual([]);
    expect(other.warnings.join()).toMatch(/home_time_zone: this device's zone “Etc\/Unknown” isn't kept/);
  });

  it('[DATA-27] week start is a synced setting that filters use; its row id comes from the key', async () => {
    const t = createTestCore();
    expect(await weekStart(t.ctx)).toBe(1);
    await t.task({ title: 'sunday', do_date: FIXTURE_TODAY });
    const thisWeek = await parse(t, 'do in this_week');
    expect((await queryTasks(t.ctx, await t.schema(), { filter: thisWeek })).map((r) => r.title)).toEqual(['sunday']); // Mon 21 – Sun 27
    await inTx(t.ctx, (tx) => setWeekStart(tx, t.ctx, { day: 7 }));
    expect(await readSetting(t.ctx, 'week_start')).toBe(7);
    expect((await storedRows(t, 'setting')).map((r) => r.id)).toEqual([settingId(t.ctx, 'week_start')]);
    // Weeks now start on Sunday 27, so Sunday is still in this week; Saturday 26 no longer is.
    await t.task({ title: 'saturday', do_date: '2026-09-26' });
    expect((await queryTasks(t.ctx, await t.schema(), { filter: thisWeek })).map((r) => r.title)).toEqual(['sunday']);
    await expect(inTx(t.ctx, (tx) => setWeekStart(tx, t.ctx, { day: 9 }))).rejects.toThrow(
      /1 \(Monday\) to 7 \(Sunday\)/,
    );
  });
});

describe('[DATA-62] the Workdays (ADR 210)', () => {
  it('[DATA-62] Monday to Friday until set; each day its own row, whose id comes from its key; the schema reads them', async () => {
    const t = createTestCore();
    expect(await workdays(t.ctx)).toEqual(['MO', 'TU', 'WE', 'TH', 'FR']);
    await inTx(t.ctx, (tx) => setWorkday(tx, t.ctx, { day: 'SU', workday: true }));
    await inTx(t.ctx, (tx) => setWorkday(tx, t.ctx, { day: 'FR', workday: false }));
    expect((await t.schema()).workdays).toEqual(['MO', 'TU', 'WE', 'TH', 'SU']);
    const rows = await storedRows(t, 'setting');
    expect(rows.map((r) => [r.id, r.key, r.value]).sort()).toEqual(
      [
        [settingId(t.ctx, workdayKey('FR')), 'workday:FR', 'false'],
        [settingId(t.ctx, workdayKey('SU')), 'workday:SU', 'true'],
      ].sort(),
    );
  });

  it('[DATA-62] the last workday can’t be turned off; a day that isn’t one is refused; a yes/no only', async () => {
    const t = createTestCore();
    for (const day of ['TU', 'WE', 'TH', 'FR'] as const)
      await inTx(t.ctx, (tx) => setWorkday(tx, t.ctx, { day, workday: false }));
    await expect(inTx(t.ctx, (tx) => setWorkday(tx, t.ctx, { day: 'MO', workday: false }))).rejects.toThrow(
      'At least one day is a workday.',
    );
    await inTx(t.ctx, (tx) => setWorkday(tx, t.ctx, { day: 'SA', workday: false })); // a day already off: no last one turned off
    expect(await workdays(t.ctx)).toEqual(['MO']);
    await expect(inTx(t.ctx, (tx) => setWorkday(tx, t.ctx, { day: 'XX', workday: true }))).rejects.toThrow(
      'XX isn’t a weekday (MO to SU).',
    );
    expect(settingProblem(workdayKey('MO'), 'yes')).toBe('Whether a day is a workday is yes or no.');
  });

  it('[DATA-62] review F4 of 23b7af7: with every day stored off, shown as the defaults, a change starts from them', async () => {
    for (const [change, after] of [
      [{ day: 'SA', workday: true }, ['MO', 'TU', 'WE', 'TH', 'FR', 'SA']],
      [{ day: 'MO', workday: false }, ['TU', 'WE', 'TH', 'FR']],
    ] as const) {
      const t = createTestCore();
      for (const d of WEEKDAYS)
        await writtenElsewhere(t, 'setting', settingId(t.ctx, workdayKey(d)), {
          key: workdayKey(d),
          value: 'false',
          isDeleted: 0,
        });
      expect(await workdays(t.ctx)).toEqual(['MO', 'TU', 'WE', 'TH', 'FR']);
      await inTx(t.ctx, (tx) => setWorkday(tx, t.ctx, change));
      expect(await workdays(t.ctx), change.day).toEqual(after);
    }
  });

  it('[DATA-62] a day’s value, else its default; none a workday reads as every day’s default (§4 rule 3)', () => {
    expect(workdaysOf(() => undefined)).toEqual(['MO', 'TU', 'WE', 'TH', 'FR']);
    expect(workdaysOf((d) => (d === 'SU' ? true : d === 'FR' ? false : undefined))).toEqual([
      'MO',
      'TU',
      'WE',
      'TH',
      'SU',
    ]);
    expect(workdaysOf(() => false)).toEqual(['MO', 'TU', 'WE', 'TH', 'FR']);
    expect(workdaysOf((d) => d === 'SA')).toEqual(['SA']);
  });
});

describe('[PROP-23] the property P sets (ADR 108)', () => {
  const idOf = async (t: TestCore, key: string) => (await t.schema()).properties.find((p) => p.key === key)!.id;
  const setP = async (t: TestCore, key: string, on: boolean) => {
    const schema = await t.schema();
    await inTx(t.ctx, (tx) =>
      setPProperty(tx, t.ctx, schema, { id: schema.properties.find((p) => p.key === key)!.id, on }),
    );
  };
  const pKey = async (t: TestCore) => propertyForP(await t.schema())?.key;

  it('[PROP-23] never set, P sets priority and nothing is stored; on moves it there, by id, in one row whose id comes from its key', async () => {
    const t = createTestCore();
    await addMockProperties(t);
    expect(await pKey(t)).toBe('priority');
    expect(await storedRows(t, 'setting')).toEqual([]);
    await setP(t, 'energy', true);
    expect(await pKey(t)).toBe('energy');
    expect(await readSetting(t.ctx, P_PROPERTY_SETTING)).toBe(await idOf(t, 'energy'));
    await setP(t, 'estimate', true);
    expect(await pKey(t)).toBe('estimate');
    expect((await storedRows(t, 'setting')).map((r) => r.id)).toEqual([settingId(t.ctx, P_PROPERTY_SETTING)]);
  });

  it('[PROP-23] off on the property P sets unbinds it, though priority is there; off on another changes nothing', async () => {
    const t = createTestCore();
    await addMockProperties(t);
    await setP(t, 'energy', false); // P sets priority: the switch on Energy was off already
    expect(await storedRows(t, 'setting')).toEqual([]);
    await setP(t, 'priority', false);
    expect(await readSetting(t.ctx, P_PROPERTY_SETTING)).toBe(UNBOUND);
    expect(await pKey(t)).toBeUndefined();
  });

  it('[PROP-23] a rename keeps P; a deletion unbinds it, with no fallback to priority', async () => {
    const t = createTestCore();
    await addMockProperties(t);
    await setP(t, 'energy', true);
    const id = await idOf(t, 'energy');
    let schema = await t.schema();
    await inTx(t.ctx, async (tx) => void (await renamePropertyKey(tx, t.ctx, schema, { id, key: 'oomph' })));
    expect(await pKey(t)).toBe('oomph');
    schema = await t.schema();
    await inTx(t.ctx, (tx) => deleteProperty(tx, t.ctx, schema, { id }));
    expect(await pKey(t)).toBeUndefined();
  });

  it('[PROP-23] [PROP-22] only a property with a valid key can take P', async () => {
    const t = createTestCore();
    const schema = await t.schema();
    await expect(
      inTx(t.ctx, (tx) => setPProperty(tx, t.ctx, schema, { id: asPropId('nothing'), on: true })),
    ).rejects.toThrow(/valid key/);
  });

  it('[PROP-23] [EXP-09] the setting holds an id or the empty text: anything else is a problem', () => {
    expect(settingProblem(P_PROPERTY_SETTING, 'p1')).toBeNull();
    expect(settingProblem(P_PROPERTY_SETTING, UNBOUND)).toBeNull();
    expect(settingProblem(P_PROPERTY_SETTING, 3)).toMatch(/by its id/);
  });
});

describe('a synced setting this version can’t use (ADR 124, Q42, R-111)', () => {
  /** A setting row as sync, an import or a newer version could leave it: the stored text, as is. */
  const stored = (t: TestCore, key: string, value: string) =>
    writtenElsewhere(t, 'setting', settingId(t.ctx, key), { key, value, isDeleted: 0 });

  it('[UI-98] a time format other than "24h" or "12h" reads as 24-hour, and the row is left', async () => {
    for (const value of ['"24"', '"12H"', '12', '{nope']) {
      const t = createTestCore();
      t.warnings.length = 0;
      await stored(t, TIME_FORMAT_SETTING, value);
      expect(await timeFormat(t.ctx), value).toBe('24h');
      expect(t.warnings.join(), value).toMatch(/time_format/);
      expect((await storedRows(t, 'setting'))[0]?.value, value).toBe(value);
    }
  });

  it('[DATA-42] a home time zone this device doesn’t know reads as unset, and the row is left', async () => {
    for (const value of ['"Mars/Base"', '"+05:30"', '5', '{nope']) {
      const t = createTestCore();
      t.warnings.length = 0;
      await stored(t, HOME_TIME_ZONE_SETTING, value);
      expect(await homeTimeZone(t.ctx), value).toBeNull();
      expect(t.warnings.join(), value).toMatch(/home_time_zone/);
      expect((await storedRows(t, 'setting'))[0]?.value, value).toBe(value);
    }
  });

  it('[DATA-27] a week start of 0, 8, "1" or text that isn’t JSON reads as Monday, and the row is left', async () => {
    for (const value of ['0', '8', '"1"', '{nope']) {
      const t = createTestCore();
      t.warnings.length = 0;
      await stored(t, WEEK_START_SETTING, value);
      expect(await weekStart(t.ctx), value).toBe(1);
      expect(t.warnings.join(), value).toMatch(/week_start/);
      expect((await storedRows(t, 'setting'))[0]?.value, value).toBe(value); // a newer version's choice survives
    }
  });

  it('[DATA-31] a stored "false" (text, not a yes/no) isn’t inherited: the field keeps its default', async () => {
    const t = createTestCore();
    await stored(t, inheritedKey('due_date'), '"false"');
    expect(await inheritedFields(t.ctx)).toContain('due_date'); // inherited by default
    await stored(t, inheritedKey('inbox'), '"false"');
    expect(await inheritedFields(t.ctx)).toContain('inbox');
    await stored(t, inheritedKey('inbox'), 'false');
    expect(await inheritedFields(t.ctx)).not.toContain('inbox'); // a real no
  });

  it('[DATA-27] [DATA-31] malformed settings don’t stop the schema loading: the week start and an inherited field read their defaults', async () => {
    const t = createTestCore();
    await stored(t, WEEK_START_SETTING, '{nope');
    await stored(t, inheritedKey('inbox'), '{nope');
    const schema = await loadSchema(t.ctx); // threw "malformed JSON" before ADR 124
    expect(schema.compile.weekStart).toBe(1);
    expect(schema.inherited).toContain('inbox');
    expect(await inheritedFields(t.ctx)).toContain('inbox');
    expect(await queryTasks(t.ctx, schema)).toEqual([]);
  });

  it('[PROP-23] a P binding that isn’t an id reads as never set', async () => {
    const t = createTestCore();
    await stored(t, P_PROPERTY_SETTING, '3');
    expect(await readSetting(t.ctx, P_PROPERTY_SETTING)).toBeUndefined();
  });

  it('[DATA-27] [DATA-31] [DATA-62] [PROP-23] [UI-98] [UI-106] whatever a setting row holds, its reader never throws, and reads only what the write check lets through (B-04)', async () => {
    const keys: SettingKey[] = [
      ...OWN_SETTING_KEYS,
      ...INHERITABLE_FIELDS.map(inheritedKey),
      ...CHIP_FIELDS.map((f) => chipKey(f.name)),
      ...WEEKDAYS.map(workdayKey),
    ]; // review F1 of 78eec7d: from the catalogue
    const text = fc.oneof(
      fc.string(),
      fc.jsonValue().map((v) => JSON.stringify(v)),
      fc.constantFrom(
        '1',
        '7',
        'true',
        '"p1"',
        '""',
        '"12h"',
        '"07:15"',
        '"24:00"',
        '"Asia/Calcutta"',
        '"Europe/Kyiv"',
      ),
    );
    await fc.assert(
      fc.asyncProperty(fc.constantFrom(...keys), text, async (key, value) => {
        const t = createTestCore();
        await stored(t, key, value);
        const read = await readSetting(t.ctx, key);
        if (read === undefined) return;
        // what is read passes the write check, and is what was stored, a zone by its current name ([DATA-42])
        const asStored: unknown = JSON.parse(value);
        const expected =
          key === HOME_TIME_ZONE_SETTING && typeof asStored === 'string' ? currentZoneName(asStored) : asStored;
        expect([read, settingProblem(key, read)]).toEqual([expected, null]);
      }),
      { numRuns: 200 },
    );
  });

  it('a setting is read and written as its own type: another doesn’t compile (B-04)', () => {
    const write = (tx: Parameters<typeof setSettingTx>[0], t: TestCore) => [
      // @ts-expect-error the week start is a day number
      setSettingTx(tx, t.ctx, WEEK_START_SETTING, '1'),
      // @ts-expect-error an inherited field's row is a yes/no
      setSettingTx(tx, t.ctx, inheritedKey('inbox'), 'false'),
      // @ts-expect-error no list: a setting holds one value (§4 rule 2)
      setSettingTx(tx, t.ctx, P_PROPERTY_SETTING, ['p1']),
      // @ts-expect-error a key no setting has
      setSettingTx(tx, t.ctx, 'week_starts', 1),
      setSettingTx(tx, t.ctx, WEEK_START_SETTING, 1),
    ];
    const read = async (t: TestCore): Promise<number | undefined> => readSetting(t.ctx, WEEK_START_SETTING); // a number, without a cast
    expect([typeof write, typeof read]).toEqual(['function', 'function']);
  });
});
