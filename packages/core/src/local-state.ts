// [DATA-13] Every value kept on this device only, never synced (R-142, ADR 160): the catalogue its reader test and a
// join's carry are derived from. A new local value is a `localValue(…)` beside its owner and a line here.
import type { LocalState } from '@cinnabar/storage/adapter';
import { AGENT_CAUGHT_UP } from './agent/caught-up';
import { TEXT_SIZE } from './commands/text-size';
import { THEME } from './commands/theme';
import { DEVICE_LABEL } from './device';
import { ASK_TO_KEEP } from './keeping';
import { COLLAPSED, VIEW_FOLDS } from './folds';
import { localValue, readLocal, writeLocal, type LocalValue } from './local-value';
import { MORNING_SUMMARY } from './morning-summary';
import { MAC_UPDATES } from './updates';
import { OLD_PAUSED, OLD_RELAY, SYNC } from './relay';
import { NOTIFY, REMINDER_KEYS, REMINDER_NEXT } from './reminders';
import { DETAILED_TIMING } from './wake-log';
import { TYPING } from './typing';

/** [VIEW-02] The view last open in this account, on this device. */
export const LAST_VIEW = localValue<string>('lastView', 'account', (v) => (typeof v === 'string' ? v : undefined));

export const LOCAL_STATE: readonly LocalValue<unknown>[] = [
  SYNC,
  OLD_RELAY,
  OLD_PAUSED,
  DEVICE_LABEL,
  THEME,
  TEXT_SIZE,
  ASK_TO_KEEP,
  COLLAPSED,
  VIEW_FOLDS,
  LAST_VIEW,
  TYPING,
  NOTIFY,
  MORNING_SUMMARY,
  MAC_UPDATES,
  REMINDER_KEYS,
  REMINDER_NEXT,
  DETAILED_TIMING,
  AGENT_CAUGHT_UP,
];

/** [UI-120] The settings kept here, each with the labels of its rows in Settings. */
const KEPT_HERE_ROWS = [
  [THEME, ['Theme']],
  [TEXT_SIZE, ['Text size']],
  [DEVICE_LABEL, ['This device’s name']],
  [MAC_UPDATES, ['Check for updates']],
  [NOTIFY, ['Show notifications']],
  [MORNING_SUMMARY, ['Morning summary']],
  [SYNC, ['Sync', 'Relay']],
] as const satisfies readonly (readonly [LocalValue<unknown>, readonly string[]])[];

/** [UI-120] A row's label in Settings for a setting kept here: the only labels the "This device" pill is drawn with (`KeptHereLabel.vue`). */
export type KeptHereLabel = (typeof KEPT_HERE_ROWS)[number][1][number];

/**
 * [UI-120] ADR 255 decision 6: the values kept here that a person sets in Settings, each with the labels of its rows,
 * which carry the "This device" pill: drawn only by `KeptHereLabel.vue`, given one of these labels, and each label drawn
 * once (`tests/integration/kept-here-labels.test.ts`). Every other value in `LOCAL_STATE` is in
 * `KEPT_HERE_NOT_SETTINGS`, with why, so a new one can't be added without deciding whether Settings marks it.
 */
export const SETTINGS_KEPT_HERE: ReadonlyMap<LocalValue<unknown>, readonly KeptHereLabel[]> = new Map<
  LocalValue<unknown>,
  readonly KeptHereLabel[]
>(KEPT_HERE_ROWS);

/** [UI-120] The values kept here that aren't settings in Settings, each with why it carries no pill. */
export const KEPT_HERE_NOT_SETTINGS: ReadonlyMap<LocalValue<unknown>, string> = new Map<LocalValue<unknown>, string>([
  [OLD_RELAY, 'an older version’s relay, read once into Sync'],
  [OLD_PAUSED, 'an older version’s pause, read once into Sync'],
  [ASK_TO_KEEP, 'a note a join leaves for the joined account, not a choice'],
  [COLLAPSED, 'what an older version kept collapsed, read and no longer written'],
  [VIEW_FOLDS, 'what each view folds, set in the list'],
  [LAST_VIEW, 'the view last open'],
  [TYPING, 'what was typed and not yet saved'],
  [REMINDER_KEYS, 'which reminders this device planned'],
  [REMINDER_NEXT, 'the next number this device hands the OS for a reminder'],
  [DETAILED_TIMING, 'in Help → Diagnostics, not Settings'],
  [AGENT_CAUGHT_UP, 'the agent’s own mark of having caught up'],
]);

/** [UI-23] [CMD-53] What is this device's rather than its account's (every value scoped `device`), which a join and an erase carry (ADR 140). */
const DEVICE_STATE = LOCAL_STATE.filter((value) => value.scope === 'device');

/** [UI-23] Carries this device's own values into the account `to` (ADR 160): each that reads here; none kept, `to`'s stays. */
export async function carryDeviceState(
  from: Pick<LocalState, 'get'>,
  to: Pick<LocalState, 'set' | 'oneAtATime'>,
): Promise<void> {
  for (const value of DEVICE_STATE) {
    const kept = await readLocal(from, value);
    if (kept !== undefined) await writeLocal(to, value, kept);
  }
}
