// Synced settings ([DATA-27]): preferences that change what filters mean on every device.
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

/** 1 = Monday … 7 = Sunday; the synced value, else the context's default (Monday). */
export async function weekStart(ctx: CoreContext): Promise<number> {
  return (await getSetting<number>(ctx, 'week_start')) ?? ctx.weekStart;
}

export async function setWeekStartTx(tx: Tx, ctx: CoreContext, day: number): Promise<void> {
  if (!Number.isInteger(day) || day < 1 || day > 7) throw new CoreError('Week start is a day from 1 (Monday) to 7 (Sunday).');
  await setSettingTx(tx, ctx, 'week_start', day);
}
