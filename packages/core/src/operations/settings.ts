// Domain operations on synced settings ([DATA-27], ADR 077). Each runs inside the caller's
// transaction, so a command stays one undo step.
import { CoreError, type CoreContext } from '../context';
import { DEFAULT_INHERITED, getSetting, setSettingTx } from '../settings';
import type { Tx } from '../tx';

/** [DATA-27] The first day of the week: 1 = Monday … 7 = Sunday. */
export async function setWeekStart(tx: Tx, ctx: CoreContext, input: { day: number }): Promise<void> {
  const { day } = input;
  if (!Number.isInteger(day) || day < 1 || day > 7) throw new CoreError('Week start is a day from 1 (Monday) to 7 (Sunday).');
  await setSettingTx(tx, ctx, 'week_start', day);
}

/** [PROP-17] [DATA-31] Whether subtasks inherit a built-in field. */
export async function setInherited(tx: Tx, ctx: CoreContext, input: { field: string; inherited: boolean }): Promise<void> {
  const { field, inherited } = input;
  if (!(field in DEFAULT_INHERITED)) throw new CoreError(`${field} can’t be inherited.`);
  const stored = (await getSetting<Record<string, boolean>>(ctx, 'inherited_fields')) ?? {};
  await setSettingTx(tx, ctx, 'inherited_fields', { ...stored, [field]: inherited });
}
