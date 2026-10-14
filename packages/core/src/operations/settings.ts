// Domain operations on synced settings ([DATA-27], ADR 077). Each runs inside the caller's
// transaction, so a command stays one undo step.
import { CoreError, type CoreContext } from '../context';
import { propertyForP } from '../property-for-p';
import type { Schema } from '../query';
import { DEFAULT_INHERITED, inheritedKey, P_PROPERTY_SETTING, setSettingTx, UNBOUND } from '../settings';
import type { Tx } from '../tx';

/** [DATA-27] The first day of the week: 1 = Monday … 7 = Sunday. */
export async function setWeekStart(tx: Tx, ctx: CoreContext, input: { day: number }): Promise<void> {
  const problem = settingProblem('week_start', input.day);
  if (problem) throw new CoreError(problem);
  await setSettingTx(tx, ctx, 'week_start', input.day);
}

/** [PROP-17] [DATA-31] Whether subtasks inherit a built-in field: that field's own row (ADR 084). */
export async function setInherited(tx: Tx, ctx: CoreContext, input: { field: string; inherited: boolean }): Promise<void> {
  const { field, inherited } = input;
  if (!(field in DEFAULT_INHERITED)) throw new CoreError(`${field} can’t be inherited.`);
  const problem = settingProblem(inheritedKey(field), inherited);
  if (problem) throw new CoreError(problem);
  await setSettingTx(tx, ctx, inheritedKey(field), inherited);
}

/**
 * [PROP-23] "Set with P": on binds `P` to the property, by id, moving it from any other; off unbinds it
 * when `P` sets this property, and changes nothing when it sets another (the switch was off already).
 */
export async function setPProperty(tx: Tx, ctx: CoreContext, schema: Schema, input: { id: string; on: boolean }): Promise<void> {
  const { id, on } = input;
  if (on && !schema.properties.some((x) => x.id === id)) throw new CoreError('Only a property with a valid key can be set with P.'); // a flagged one ([PROP-22]) is in no task's columns
  if (!on && propertyForP(schema)?.id !== id) return;
  await setSettingTx(tx, ctx, P_PROPERTY_SETTING, on ? id : UNBOUND);
}

/**
 * What a synced setting's value needs, or null ([DATA-27], [DATA-31], [PROP-23]): the week start a day
 * 1–7, an inherited field's row a yes/no, `P`'s property an id or the empty text (one naming no property
 * this account has is no problem: `P` is then unbound, as after a deletion). Every write asks it, and
 * an import of every setting in the file ([EXP-09], ADR 088). A key no reader knows is no problem: no reader reads it (a field a later version
 * lets inherit, in a file from that version, is one; `setInherited` refuses such a field itself).
 */
export function settingProblem(key: string, value: unknown): string | null {
  if (key === P_PROPERTY_SETTING) return typeof value === 'string' ? null : 'The property set with P is named by its id.';
  if (key === 'week_start') return Number.isInteger(value) && (value as number) >= 1 && (value as number) <= 7 ? null : 'Week start is a day from 1 (Monday) to 7 (Sunday).';
  const field = Object.keys(DEFAULT_INHERITED).find((f) => inheritedKey(f) === key);
  return field && typeof value !== 'boolean' ? `Whether ${field} is inherited is yes or no.` : null;
}
