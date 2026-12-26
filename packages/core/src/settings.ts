// Synced settings ([DATA-27]): preferences that change what filters mean on every device. Changing
// one is an operation (`operations/settings.ts`, ADR 077).
import { parsedJson } from './json';
import {
  asPropId,
  BUILTIN_FIELDS,
  CHIP_FIELDS,
  DEFAULT_WEEK_START,
  INHERITABLE_FIELDS,
  isTimeOfDay,
  type ChipField,
  type InheritableField,
  type PropId,
} from '@cinnabar/filter';
import type { MutationOp } from '@cinnabar/storage/adapter';
import { currentZoneName, DEFAULT_TIME_FORMAT, isKnownZone, TIME_FORMATS, type TimeFormat } from './clock';
import type { CoreContext } from './context';
import { settingId } from './ids';
import { notDeleted, revived } from './lifecycle';
import { DEFAULT_WORKDAYS, WEEKDAYS, type Weekday, type Weekdays } from './repeat-rule';
import type { Tx } from './tx';

/** [DATA-27] The week start's setting key. */
export const WEEK_START_SETTING = 'week_start';
/** [UI-98] The time format's setting key (ADR 200 decision 8). */
export const TIME_FORMAT_SETTING = 'time_format';
/** [UI-106] The morning summary's time of day, `HH:MM` (ADR 200 decision 44). */
export const MORNING_TIME_SETTING = 'morning_time';
/** [UI-106] The morning summary's time when never set. */
export const DEFAULT_MORNING_TIME = '09:00';
/** [DATA-42] The home time zone's setting key (ADR 128): the zone of anything with no device of its own, the agent's "today". */
export const HOME_TIME_ZONE_SETTING = 'home_time_zone';
/** [PROP-23] The synced setting naming the property `P` sets (ADR 108); its value is a property id, or `UNBOUND`. */
export const P_PROPERTY_SETTING = 'p_property';

/**
 * A synced setting's reader (B-04, lesson 6): its value as this version can use it, else undefined, and what
 * a value it refuses needs. The write check (`settingProblem`) is the same function, so the two can't differ.
 * A setting holds one value, never a list or a map, which two devices would read, change and write back (§4 rule 2).
 */
interface SettingCodec<T extends string | number | boolean> {
  read: (stored: unknown) => T | undefined;
  needs: string;
}
const isDay = (v: unknown): v is number => Number.isInteger(v) && (v as number) >= 1 && (v as number) <= 7;
const yesNo = (needs: string): SettingCodec<boolean> => ({
  read: (v) => (typeof v === 'boolean' ? v : undefined),
  needs,
});
/** The settings with a key of their own; each built-in field's inherited row is `inheritedKey(field)`, its chip row `chipKey(field)`. */
const SETTINGS = {
  [WEEK_START_SETTING]: {
    read: (v) => (isDay(v) ? v : undefined),
    needs: 'Week start is a day from 1 (Monday) to 7 (Sunday).',
  } satisfies SettingCodec<number>,
  // One naming no property this account has is no problem: `P` is then unbound, as after a deletion.
  [P_PROPERTY_SETTING]: {
    read: (v) => (typeof v === 'string' ? v : undefined),
    needs: 'The property set with P is named by its id.',
  } satisfies SettingCodec<string>,
  [TIME_FORMAT_SETTING]: {
    read: (v) => TIME_FORMATS.find((f) => f === v),
    needs: 'The time format is 24h or 12h.',
  } satisfies SettingCodec<TimeFormat>,
  [MORNING_TIME_SETTING]: {
    read: (v) => (isTimeOfDay(v) ? v : undefined),
    needs: 'The morning summary’s time is a time of day, HH:MM.',
  } satisfies SettingCodec<string>,
  [HOME_TIME_ZONE_SETTING]: {
    // read by its current name, however it was stored (an import, an older build, a platform's older name), writing nothing
    read: (v) => (isKnownZone(v) ? currentZoneName(v) : undefined),
    needs: 'The home time zone is a time zone this device knows, such as Asia/Kolkata.',
  } satisfies SettingCodec<string>,
};
type OwnKey = keyof typeof SETTINGS;
/** The settings with a key of their own, from the catalogue (a test of every reader reads them, B-04). */
export const OWN_SETTING_KEYS = Object.keys(SETTINGS) as OwnKey[]; // the catalogue's own keys
/** A synced setting's key: one of `SETTINGS`, a built-in field's inherited row or chip row, or a view's mark that its chips had the dates added. */
export type SettingKey =
  | OwnKey
  | ReturnType<typeof inheritedKey>
  | ReturnType<typeof chipKey>
  | ReturnType<typeof chipDatesKey>
  | ReturnType<typeof workdayKey>;
/** What a setting holds. */
export type SettingValueOf<K extends SettingKey> = K extends OwnKey
  ? NonNullable<ReturnType<(typeof SETTINGS)[K]['read']>>
  : boolean;

/**
 * The settings whose key ends in a name, each with its form as the spec's *Setting keys* writes it (ADR 265) and the
 * reader of a key in it; `codecOf` asks them, so a family it reads is one the list names.
 */
const KEY_FAMILIES: readonly { form: string; codec: (key: string) => SettingCodec<boolean> | undefined }[] = [
  {
    form: 'inherited:<field>',
    codec: (key) => {
      const field = INHERITABLE_FIELDS.find((f) => inheritedKey(f) === key);
      return field && yesNo(`Whether ${field} is inherited is yes or no.`);
    },
  },
  {
    form: 'chip:<field>',
    codec: (key) => {
      const chip = CHIP_FIELDS.find((f) => chipKey(f.name) === key);
      return chip && yesNo(`Whether ${chip.name} is a default chip is yes or no.`);
    },
  },
  {
    form: 'workday:<day>',
    codec: (key) =>
      WEEKDAYS.some((d) => workdayKey(d) === key) ? yesNo('Whether a day is a workday is yes or no.') : undefined,
  },
  {
    form: 'chips_dates_added:<view id>',
    codec: (key) =>
      key.startsWith(CHIP_DATES_PREFIX) ? yesNo('Whether a view’s chips had the dates added is yes or no.') : undefined,
  },
];
/** [EXP-01] Every setting key this version reads: its own keys, and each family's form (ADR 265). */
export const SETTING_KEY_FORMS: readonly string[] = [...OWN_SETTING_KEYS, ...KEY_FAMILIES.map((f) => f.form)];

/** The reader of a stored setting `key`; none for a key this version doesn't know (no reader reads it). */
function codecOf(key: string): SettingCodec<string | number | boolean> | undefined {
  if (Object.hasOwn(SETTINGS, key)) return SETTINGS[key as OwnKey];
  for (const family of KEY_FAMILIES) {
    const codec = family.codec(key);
    if (codec) return codec;
  }
  return undefined;
}

/**
 * [ADR 124, Q42] A stored setting's value as this version can use it, else undefined: one that doesn't
 * parse, or that its reader refuses (left by sync, an import or a newer version), reads as never
 * set, so the reader's default applies; the row is left as it is, and a warning names it.
 */
function usable(
  ctx: CoreContext,
  key: string,
  stored: string | null | undefined,
): string | number | boolean | undefined {
  if (stored == null) return undefined;
  const parsed = parsedJson(stored);
  if (!parsed) {
    ctx.logger.warn(`setting ${key}: the stored value isn't readable; the default is used (ADR 124)`);
    return undefined;
  }
  const value = parsed.value;
  const codec = codecOf(key);
  const read = codec?.read(value);
  if (codec && read === undefined)
    ctx.logger.warn(`setting ${key}: ${codec.needs} The stored value is left, and the default is used (ADR 124).`);
  return read;
}

/** A synced setting as this version can use it, or undefined when never set or not usable (ADR 124). */
export async function readSetting<K extends SettingKey>(
  ctx: CoreContext,
  key: K,
): Promise<SettingValueOf<K> | undefined> {
  const [row] = await ctx.storage.query<{ value: string | null }>({
    sql: `SELECT value FROM setting WHERE id = ? AND ${notDeleted()}`,
    params: [settingId(ctx, key)],
  });
  return usable(ctx, key, row?.value) as SettingValueOf<K> | undefined; // the key's own reader read it
}

/** A setting's row as written: its key, its value as JSON, live. The one shape both of its writers use. */
const settingValues = <K extends SettingKey>(key: K, value: SettingValueOf<K>) => ({
  key,
  value: JSON.stringify(value),
  ...revived('setting'),
});

export async function setSettingTx<K extends SettingKey>(
  tx: Tx,
  ctx: CoreContext,
  key: K,
  value: SettingValueOf<K>,
): Promise<void> {
  await tx.upsert('setting', settingId(ctx, key), settingValues(key, value));
}

/**
 * [DATA-42] ADR 128 decision 3: the home time zone a new account starts with, this device's (its clock's), written by
 * `seedNewAccount` alone; none when the setting's own check refuses the zone the platform reports, which leaves it
 * unset, as an account made before the setting (ADR 128 decision 5).
 */
export function homeZoneSeed(ctx: CoreContext): MutationOp[] {
  const zone = currentZoneName(ctx.clock.timeZone); // stored by its current name, whatever the platform calls it
  const problem = settingProblem(HOME_TIME_ZONE_SETTING, zone);
  if (problem) {
    ctx.logger.warn(`setting ${HOME_TIME_ZONE_SETTING}: this device's zone “${zone}” isn't kept: ${problem}`);
    return [];
  }
  const id = settingId(ctx, HOME_TIME_ZONE_SETTING);
  return [{ type: 'upsert', table: 'setting', id, values: settingValues(HOME_TIME_ZONE_SETTING, zone) }];
}

/** [DATA-27] 1 = Monday … 7 = Sunday; the synced value, else `DEFAULT_WEEK_START` (Monday). */
export async function weekStart(ctx: CoreContext): Promise<number> {
  return (await readSetting(ctx, WEEK_START_SETTING)) ?? DEFAULT_WEEK_START;
}

/** [UI-98] 24- or 12-hour: the synced value, else `DEFAULT_TIME_FORMAT` (24-hour). */
export async function timeFormat(ctx: CoreContext): Promise<TimeFormat> {
  return (await readSetting(ctx, TIME_FORMAT_SETTING)) ?? DEFAULT_TIME_FORMAT;
}

/** [AGENT-15] What the agent answers, and `join` says, while the account has no home time zone. */
export const HOME_ZONE_NEEDED_TEXT = 'Set a home time zone in Settings → General first.';

/** [DATA-42] The home time zone, or null when never set or not usable here: no default (ADR 128 decision 5). */
export async function homeTimeZone(ctx: CoreContext): Promise<string | null> {
  return (await readSetting(ctx, HOME_TIME_ZONE_SETTING)) ?? null;
}

/** [UI-106] The morning summary's time (`HH:MM`): the synced value, else `DEFAULT_MORNING_TIME` (09:00). */
export async function morningTime(ctx: CoreContext): Promise<string> {
  return (await readSetting(ctx, MORNING_TIME_SETTING)) ?? DEFAULT_MORNING_TIME;
}

/** [PROP-23] Stored when `P` is switched off: an explicit "no property", unlike never set. */
export const UNBOUND = '' as const;
/** What it holds: a property id, `UNBOUND`, or `undefined` when never set (then `propertyForP` works out the default). */
export type PBinding = PropId | typeof UNBOUND | undefined;
/** [PROP-23] The binding as stored. */
export async function readPBinding(ctx: CoreContext): Promise<PBinding> {
  const stored = await readSetting(ctx, P_PROPERTY_SETTING);
  return stored === undefined || stored === UNBOUND ? stored : asPropId(stored); // a stored property's id
}

/** [PROP-17] Built-in fields that can be inherited, and whether they are by default (ADR 020). */
export const DEFAULT_INHERITED = Object.fromEntries(
  BUILTIN_FIELDS.flatMap((f) => (f.inherit ? [[f.name, f.inherit.byDefault]] : [])),
) as Readonly<Record<InheritableField, boolean>>; // the catalogue's inheritable fields, `INHERITABLE_FIELDS` (a test holds them equal)

/** [DATA-31] A built-in field's own setting row: one per field, so two devices switching different fields both keep theirs (ADR 084, Q27). */
export const inheritedKey = (field: InheritableField) => `inherited:${field}` as const;
/** [DATA-31] The built-in fields inherited down a branch: each field's row, else its default. */
export async function inheritedFields(ctx: CoreContext): Promise<InheritableField[]> {
  const stored = await readSettings(ctx, INHERITABLE_FIELDS.map(inheritedKey));
  return INHERITABLE_FIELDS.filter((f) => stored.get(inheritedKey(f)) ?? DEFAULT_INHERITED[f]);
}

/** Several settings' rows in one read: each as this version can use it (`usable`), by key; one never set is absent. */
async function readSettings(
  ctx: CoreContext,
  keys: readonly string[],
): Promise<Map<string, string | number | boolean | undefined>> {
  const rows = await ctx.storage.query<{ key: string; value: string | null }>({
    sql: `SELECT key, value FROM setting WHERE id IN (${keys.map(() => '?').join(', ')}) AND ${notDeleted()}`,
    params: keys.map((k) => settingId(ctx, k)),
  });
  return new Map(rows.map((r) => [r.key, usable(ctx, r.key, r.value)]));
}

/**
 * What a synced setting's value needs, or null ([DATA-27], [DATA-31], [PROP-23]): what its reader refuses
 * (`SETTINGS`; the week start a day 1–7, an inherited field's row a yes/no, `P`'s property an id or the empty
 * text). Every write asks it, and an import of every setting in the file ([EXP-09], ADR 088). A key no reader
 * knows is no problem: no reader reads it (a field a later version lets inherit, in a file from that version,
 * is one; `setInherited` refuses such a field itself).
 */
export function settingProblem(key: string, value: unknown): string | null {
  const codec = codecOf(key);
  return codec && codec.read(value) === undefined ? codec.needs : null;
}

const CHIP_DATES_PREFIX = 'chips_dates_added:';
/** [PROP-28] ADR 201 decision 2: a view's mark that its chosen list holds its dates as the person chose them: one row per view (R-374). */
export const chipDatesKey = (viewId: string) => `${CHIP_DATES_PREFIX}${viewId}` as const;
/** [PROP-28] Marks a view's list as read exactly, in the step that creates the view or saves its chips. */
export const markChipDatesTx = (tx: Tx, ctx: CoreContext, viewId: string): Promise<void> =>
  setSettingTx(tx, ctx, chipDatesKey(viewId), true);
/** [PROP-28] Which of these views have their mark. */
export async function viewsWithChipDates(ctx: CoreContext, viewIds: readonly string[]): Promise<Set<string>> {
  if (!viewIds.length) return new Set();
  const stored = await readSettings(ctx, viewIds.map(chipDatesKey));
  return new Set(viewIds.filter((id) => stored.get(chipDatesKey(id)) === true));
}

/** [PROP-13] ADR 190: a built-in field's "Show as a chip by default" row: one per field, as `inheritedKey`'s (ADR 084). */
export const chipKey = (field: ChipField) => `chip:${field}` as const;
/** [PROP-13] ADR 190: each chip-able built-in field and whether it is a default chip: its row, else the catalogue's default. */
export async function builtinChipDefaults(ctx: CoreContext): Promise<{ field: ChipField; byDefault: boolean }[]> {
  const stored = await readSettings(
    ctx,
    CHIP_FIELDS.map((f) => chipKey(f.name)),
  );
  return CHIP_FIELDS.map((f) => {
    const own = stored.get(chipKey(f.name)); // a yes/no, its codec's
    return { field: f.name, byDefault: typeof own === 'boolean' ? own : f.chip.byDefault };
  });
}

/** [DATA-62] ADR 210 decision 3, D167: a weekday's Workdays row, one per day, as `chipKey`'s (ADR 084). */
export const workdayKey = (day: Weekday) => `workday:${day}` as const;

/**
 * [DATA-62] The Workdays, Monday first, from each day's own value (undefined when never set or not usable): its value,
 * else its default (Monday to Friday); when none is a workday, every day's default (§4 rule 3: two devices each turning
 * off a different last day).
 */
export function workdaysOf(own: (day: Weekday) => boolean | undefined): Weekdays {
  const days = WEEKDAYS.filter((d) => own(d) ?? DEFAULT_WORKDAYS.includes(d));
  const [first, ...rest] = days;
  return first === undefined ? DEFAULT_WORKDAYS : [first, ...rest];
}

/**
 * [DATA-62] The Workdays as stored on this account, and whether every day read as off, so the defaults stand in
 * (`workdaysOf`): the state `setWorkday` repairs before changing a day (review F4 of 23b7af7).
 */
export async function storedWorkdays(ctx: CoreContext): Promise<{ days: Weekdays; noneOn: boolean }> {
  const stored = await readSettings(ctx, WEEKDAYS.map(workdayKey));
  const own = (d: Weekday): boolean | undefined => {
    const value = stored.get(workdayKey(d)); // a yes/no, its codec's
    return typeof value === 'boolean' ? value : undefined;
  };
  return { days: workdaysOf(own), noneOn: WEEKDAYS.every((d) => !(own(d) ?? DEFAULT_WORKDAYS.includes(d))) };
}

/** [DATA-62] The Workdays as stored on this account. */
export async function workdays(ctx: CoreContext): Promise<Weekdays> {
  return (await storedWorkdays(ctx)).days;
}
