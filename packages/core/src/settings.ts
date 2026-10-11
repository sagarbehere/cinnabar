// Synced settings ([DATA-27]): preferences that change what filters mean on every device.
import { BUILTIN_FIELDS, DEFAULT_WEEK_START } from '@cinnabar/filter';
import { CoreError, type CoreContext } from './context';
import type { Tx } from './tx';

export const settingId = (ctx: CoreContext, key: string) => ctx.storage.idFromString(`setting:${key}`);

export async function getSetting<T>(ctx: CoreContext, key: string): Promise<T | undefined> {
  const [row] = await ctx.storage.query<{ value: string | null }>({
    sql: 'SELECT value FROM setting WHERE id = ? AND isDeleted IS NOT 1',
    params: [settingId(ctx, key)],
  });
  return row?.value == null ? undefined : (JSON.parse(row.value) as T);
}

export async function setSettingTx(tx: Tx, ctx: CoreContext, key: string, value: unknown): Promise<void> {
  await tx.upsert('setting', settingId(ctx, key), { key, value: JSON.stringify(value), isDeleted: 0 });
}

/** [DATA-27] 1 = Monday … 7 = Sunday; the synced value, else `DEFAULT_WEEK_START` (Monday). */
export async function weekStart(ctx: CoreContext): Promise<number> {
  return (await getSetting<number>(ctx, 'week_start')) ?? DEFAULT_WEEK_START;
}

export async function setWeekStartTx(tx: Tx, ctx: CoreContext, day: number): Promise<void> {
  if (!Number.isInteger(day) || day < 1 || day > 7) throw new CoreError('Week start is a day from 1 (Monday) to 7 (Sunday).');
  await setSettingTx(tx, ctx, 'week_start', day);
}

/** [PROP-17] Built-in fields that can be inherited, and whether they are by default (ADR 020). */
export const DEFAULT_INHERITED: Readonly<Record<string, boolean>> = Object.fromEntries(
  BUILTIN_FIELDS.flatMap((f) => (f.inherit ? [[f.name, f.inherit.byDefault]] : [])),
);

/** [DATA-31] The built-in fields inherited down a branch: the synced setting over the defaults. */
export async function inheritedFields(ctx: CoreContext): Promise<string[]> {
  const stored = (await getSetting<Record<string, boolean>>(ctx, 'inherited_fields')) ?? {};
  return Object.keys(DEFAULT_INHERITED).filter((f) => stored[f] ?? DEFAULT_INHERITED[f]);
}

export async function setInheritedTx(tx: Tx, ctx: CoreContext, field: string, inherited: boolean): Promise<void> {
  if (!(field in DEFAULT_INHERITED)) throw new CoreError(`${field} can’t be inherited.`);
  const stored = (await getSetting<Record<string, boolean>>(ctx, 'inherited_fields')) ?? {};
  await setSettingTx(tx, ctx, 'inherited_fields', { ...stored, [field]: inherited });
}
