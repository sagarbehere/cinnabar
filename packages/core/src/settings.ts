// Synced settings ([DATA-27]): preferences that change what filters mean on every device. Changing
// one is an operation (`operations/settings.ts`, ADR 077).
import { asPropId, type PropId } from '@cinnabar/filter';
import { BUILTIN_FIELDS, DEFAULT_WEEK_START } from '@cinnabar/filter';
import type { CoreContext } from './context';
import { settingId } from './ids';
import { notDeleted, revived } from './lifecycle';
import type { Tx } from './tx';

/** [DATA-27] The week start's setting key. */
export const WEEK_START_SETTING = 'week_start';

/**
 * [ADR 124, Q42] A stored setting's value as this version can use it, else undefined: one that doesn't
 * parse, or that `settingProblem` refuses (left by sync, an import or a newer version), reads as never
 * set, so the reader's default applies; the row is left as it is, and a warning names it.
 */
function usable(ctx: CoreContext, key: string, stored: string | null | undefined): unknown {
  if (stored == null) return undefined;
  let value: unknown;
  try {
    value = JSON.parse(stored);
  } catch {
    ctx.logger.warn(`setting ${key}: the stored value isn't readable; the default is used (ADR 124)`);
    return undefined;
  }
  const problem = settingProblem(key, value);
  if (problem) ctx.logger.warn(`setting ${key}: ${problem} The stored value is left, and the default is used (ADR 124).`);
  return problem ? undefined : value;
}

/** A synced setting as this version can use it, or undefined when never set or not usable (ADR 124). */
export async function readSetting<T>(ctx: CoreContext, key: string): Promise<T | undefined> {
  const [row] = await ctx.storage.query<{ value: string | null }>({
    sql: `SELECT value FROM setting WHERE id = ? AND ${notDeleted()}`,
    params: [settingId(ctx, key)],
  });
  return usable(ctx, key, row?.value) as T | undefined;
}

/** A setting holds one value, never a list or a map, which two devices would read, change and write back (§4 rule 2). */
type SettingValue = string | number | boolean;

export async function setSettingTx(tx: Tx, ctx: CoreContext, key: string, value: SettingValue): Promise<void> {
  await tx.upsert('setting', settingId(ctx, key), { key, value: JSON.stringify(value), ...revived('setting') });
}

/** [DATA-27] 1 = Monday … 7 = Sunday; the synced value, else `DEFAULT_WEEK_START` (Monday). */
export async function weekStart(ctx: CoreContext): Promise<number> {
  return (await readSetting<number>(ctx, WEEK_START_SETTING)) ?? DEFAULT_WEEK_START;
}

/** [PROP-23] The synced setting naming the property `P` sets (ADR 108); its value is a property id, or `UNBOUND`. */
export const P_PROPERTY_SETTING = 'p_property';
/** [PROP-23] Stored when `P` is switched off: an explicit "no property", unlike never set. */
export const UNBOUND = '' as const;
/** What it holds: a property id, `UNBOUND`, or `undefined` when never set (then `propertyForP` works out the default). */
export type PBinding = PropId | typeof UNBOUND | undefined;
/** [PROP-23] The binding as stored. */
export async function readPBinding(ctx: CoreContext): Promise<PBinding> {
  const stored = await readSetting<string>(ctx, P_PROPERTY_SETTING);
  return stored === undefined || stored === UNBOUND ? stored : asPropId(stored); // a stored property's id
}

/** [PROP-17] Built-in fields that can be inherited, and whether they are by default (ADR 020). */
export const DEFAULT_INHERITED: Readonly<Record<string, boolean>> = Object.fromEntries(
  BUILTIN_FIELDS.flatMap((f) => (f.inherit ? [[f.name, f.inherit.byDefault]] : [])),
);

/** [DATA-31] A built-in field's own setting row: one per field, so two devices switching different fields both keep theirs (ADR 084, Q27). */
export const inheritedKey = (field: string) => `inherited:${field}`;
/** [DATA-31] The built-in fields inherited down a branch: each field's row, else its default. */
export async function inheritedFields(ctx: CoreContext): Promise<string[]> {
  const fields = Object.keys(DEFAULT_INHERITED);
  const keys = fields.map(inheritedKey);
  const rows = await ctx.storage.query<{ key: string; value: string | null }>({
    sql: `SELECT key, value FROM setting WHERE id IN (${keys.map(() => '?').join(', ')}) AND ${notDeleted()}`,
    params: keys.map((k) => settingId(ctx, k)),
  });
  const stored = new Map(rows.map((r) => [r.key, usable(ctx, r.key, r.value) as boolean | undefined]));
  return fields.filter((f) => stored.get(inheritedKey(f)) ?? DEFAULT_INHERITED[f]);
}

/**
 * What a synced setting's value needs, or null ([DATA-27], [DATA-31], [PROP-23]): the week start a day
 * 1–7, an inherited field's row a yes/no, `P`'s property an id or the empty text (one naming no property
 * this account has is no problem: `P` is then unbound, as after a deletion). Every write asks it, an
 * import of every setting in the file ([EXP-09], ADR 088), and every reader (`readSetting`, ADR 124). A key no reader knows is no problem: no reader reads it (a field a later version
 * lets inherit, in a file from that version, is one; `setInherited` refuses such a field itself).
 */
export function settingProblem(key: string, value: unknown): string | null {
  if (key === P_PROPERTY_SETTING) return typeof value === 'string' ? null : 'The property set with P is named by its id.';
  if (key === WEEK_START_SETTING) return Number.isInteger(value) && (value as number) >= 1 && (value as number) <= 7 ? null : 'Week start is a day from 1 (Monday) to 7 (Sunday).';
  const field = Object.keys(DEFAULT_INHERITED).find((f) => inheritedKey(f) === key);
  return field && typeof value !== 'boolean' ? `Whether ${field} is inherited is yes or no.` : null;
}
