// Synced settings ([DATA-27]): preferences that change what filters mean on every device. Changing
// one is an operation (`operations/settings.ts`, ADR 077).
import { BUILTIN_FIELDS, DEFAULT_WEEK_START } from '@cinnabar/filter';
import type { CoreContext } from './context';
import { notDeleted } from './lifecycle';
import type { Tx } from './tx';

export const settingId = (ctx: CoreContext, key: string) => ctx.storage.idFromString(`setting:${key}`);

export async function getSetting<T>(ctx: CoreContext, key: string): Promise<T | undefined> {
  const [row] = await ctx.storage.query<{ value: string | null }>({
    sql: `SELECT value FROM setting WHERE id = ? AND ${notDeleted()}`,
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

/** [PROP-17] Built-in fields that can be inherited, and whether they are by default (ADR 020). */
export const DEFAULT_INHERITED: Readonly<Record<string, boolean>> = Object.fromEntries(
  BUILTIN_FIELDS.flatMap((f) => (f.inherit ? [[f.name, f.inherit.byDefault]] : [])),
);

/** [DATA-31] A built-in field's own setting row: one per field, so two devices switching different fields both keep theirs (ADR 084, Q27). */
export const inheritedKey = (field: string) => `inherited:${field}`;
/** [DATA-31] The map every field was kept in before ADR 084: still read, never written. */
const OLD_INHERITED_MAP = 'inherited_fields';

/** [DATA-31] The built-in fields inherited down a branch: each field's row, else the old map, else the default. */
export async function inheritedFields(ctx: CoreContext): Promise<string[]> {
  const fields = Object.keys(DEFAULT_INHERITED);
  const keys = [...fields.map(inheritedKey), OLD_INHERITED_MAP];
  const rows = await ctx.storage.query<{ key: string; value: string | null }>({
    sql: `SELECT key, value FROM setting WHERE id IN (${keys.map(() => '?').join(', ')}) AND ${notDeleted()}`,
    params: keys.map((k) => settingId(ctx, k)),
  });
  const stored = new Map(rows.flatMap((r) => (r.value == null ? [] : [[r.key, JSON.parse(r.value) as unknown]])));
  const old = (stored.get(OLD_INHERITED_MAP) ?? {}) as Record<string, boolean>;
  return fields.filter((f) => (stored.get(inheritedKey(f)) as boolean | undefined) ?? old[f] ?? DEFAULT_INHERITED[f]);
}
