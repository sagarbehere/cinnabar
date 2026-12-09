// Domain operations on synced settings ([DATA-27], ADR 077). Each runs inside the caller's
// transaction, so a command stays one undo step.
import { isChipField, isInheritableField, type PropId } from '@cinnabar/filter';
import { CoreError, type CoreContext } from '../context';
import { propertyForP } from '../property-for-p';
import { findProperty, type Schema } from '../query';
import { currentZoneName, type TimeFormat } from '../clock';
import { WEEKDAYS } from '../repeat-rule';
import {
  chipKey,
  HOME_TIME_ZONE_SETTING,
  inheritedKey,
  MORNING_TIME_SETTING,
  P_PROPERTY_SETTING,
  setSettingTx,
  settingProblem,
  TIME_FORMAT_SETTING,
  UNBOUND,
  WEEK_START_SETTING,
  storedWorkdays,
  workdayKey,
} from '../settings';
import type { Tx } from '../tx';

/** [DATA-27] The first day of the week: 1 = Monday … 7 = Sunday. */
export async function setWeekStart(tx: Tx, ctx: CoreContext, input: { day: number }): Promise<void> {
  const problem = settingProblem(WEEK_START_SETTING, input.day);
  if (problem) throw new CoreError(problem);
  await setSettingTx(tx, ctx, WEEK_START_SETTING, input.day);
}

/**
 * [DATA-62] ADR 210 decision 3: whether one weekday is a workday, its own row only; the last workday can't be turned off.
 * A stored repeat names its days, so none changes (decision 6).
 */
export async function setWorkday(tx: Tx, ctx: CoreContext, input: { day: string; workday: boolean }): Promise<void> {
  const day = WEEKDAYS.find((d) => d === input.day); // its command's argument may be any text
  if (!day) throw new CoreError(`${input.day} isn’t a weekday (MO to SU).`);
  const problem = settingProblem(workdayKey(day), input.workday);
  if (problem) throw new CoreError(problem);
  const now = await storedWorkdays(ctx);
  if (!input.workday && now.days.length === 1 && now.days[0] === day)
    throw new CoreError('At least one day is a workday.');
  // review F4 of 23b7af7: every day stored off (two devices each turned off a different last one) reads as the defaults,
  // which Settings shows; a change starts from what it shows, so the defaults are written in the same step
  if (now.noneOn) for (const d of now.days) if (d !== day) await setSettingTx(tx, ctx, workdayKey(d), true);
  await setSettingTx(tx, ctx, workdayKey(day), input.workday);
}

/** [UI-98] Times shown 24- or 12-hour, on every device. */
export async function setTimeFormat(tx: Tx, ctx: CoreContext, input: { format: string }): Promise<void> {
  const problem = settingProblem(TIME_FORMAT_SETTING, input.format); // its command's argument may be any text
  if (problem) throw new CoreError(problem);
  await setSettingTx(tx, ctx, TIME_FORMAT_SETTING, input.format as TimeFormat);
}

/** [UI-106] The morning summary's time of day (`HH:MM`), on every device. */
export async function setMorningTime(tx: Tx, ctx: CoreContext, input: { time: string }): Promise<void> {
  const problem = settingProblem(MORNING_TIME_SETTING, input.time); // its command's argument may be any text
  if (problem) throw new CoreError(problem);
  await setSettingTx(tx, ctx, MORNING_TIME_SETTING, input.time);
}

/** [DATA-42] The home time zone (ADR 128): an IANA zone this device knows, stored by its current name. */
export async function setHomeTimeZone(tx: Tx, ctx: CoreContext, input: { zone: string }): Promise<void> {
  const problem = settingProblem(HOME_TIME_ZONE_SETTING, input.zone); // its command's argument may be any text
  if (problem) throw new CoreError(problem);
  await setSettingTx(tx, ctx, HOME_TIME_ZONE_SETTING, currentZoneName(input.zone)); // stored by its current name
}

/** [PROP-17] [DATA-31] Whether subtasks inherit a built-in field: that field's own row (ADR 084). */
export async function setInherited(
  tx: Tx,
  ctx: CoreContext,
  input: { field: string; inherited: boolean },
): Promise<void> {
  const { field, inherited } = input;
  if (!isInheritableField(field)) throw new CoreError(`${field} can’t be inherited.`); // its command's argument may be any text
  const problem = settingProblem(inheritedKey(field), inherited);
  if (problem) throw new CoreError(problem);
  await setSettingTx(tx, ctx, inheritedKey(field), inherited);
}

/** [PROP-13] ADR 190: whether a built-in field is a default chip: that field's own row (ADR 084), as `setInherited`'s. */
export async function setBuiltinChip(tx: Tx, ctx: CoreContext, input: { field: string; chip: boolean }): Promise<void> {
  const { field, chip } = input;
  if (!isChipField(field)) throw new CoreError(`${field} can’t be a chip.`); // its command's argument may be any text
  const problem = settingProblem(chipKey(field), chip);
  if (problem) throw new CoreError(problem);
  await setSettingTx(tx, ctx, chipKey(field), chip);
}

/**
 * [PROP-23] "Set with P": on binds `P` to the property, by id, moving it from any other; off unbinds it
 * when `P` sets this property, and changes nothing when it sets another (the switch was off already).
 */
export async function setPProperty(
  tx: Tx,
  ctx: CoreContext,
  schema: Schema,
  input: { id: PropId; on: boolean },
): Promise<void> {
  const { id, on } = input;
  if (on && !findProperty(schema, id, { flagged: false, hidden: false }))
    throw new CoreError('Only a property with a valid key can be set with P.'); // a flagged one ([PROP-22]) is in no task's columns
  if (!on && propertyForP(schema)?.id !== id) return;
  await setSettingTx(tx, ctx, P_PROPERTY_SETTING, on ? id : UNBOUND);
}
