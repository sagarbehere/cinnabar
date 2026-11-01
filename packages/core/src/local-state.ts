// [DATA-13] Every value kept on this device only, never synced (R-142, ADR 160): the catalogue its reader test and a
// join's carry are derived from. A new local value is a `localValue(…)` beside its owner and a line here.
import type { LocalState } from '@cinnabar/storage/adapter';
import { TEXT_SIZE } from './commands/text-size';
import { THEME } from './commands/theme';
import { DEVICE_LABEL } from './device';
import { ASK_TO_KEEP } from './keeping';
import { localValue, readLocal, updateLocal, writeLocal, type LocalValue } from './local-value';
import { OLD_PAUSED, OLD_RELAY, SYNC } from './relay';
import { TYPING } from './typing';

/** [DATA-13] The tasks whose rows are collapsed in this account, on this device. */
export const COLLAPSED = localValue<readonly string[]>('collapsed', 'account', (v) => (Array.isArray(v) && v.every((id) => typeof id === 'string') ? v : undefined));
/**
 * [DATA-13] Keeps task `id` collapsed, or not, on this device: that task's change to the list as kept now, never a
 * window's whole list, so another window's collapses stay (ADR 167). Writes only when it changes the list.
 */
export const setCollapsed = (local: Pick<LocalState, 'get' | 'set' | 'oneAtATime'>, id: string, collapsed: boolean): Promise<void> =>
  updateLocal(local, COLLAPSED, (list) => {
    const kept = new Set(list);
    if (kept.has(id) === collapsed) return { answer: undefined };
    if (collapsed) kept.add(id);
    else kept.delete(id);
    return { keep: [...kept], answer: undefined };
  });
/** [VIEW-02] The view last open in this account, on this device. */
export const LAST_VIEW = localValue<string>('lastView', 'account', (v) => (typeof v === 'string' ? v : undefined));

export const LOCAL_STATE: readonly LocalValue<unknown>[] = [SYNC, OLD_RELAY, OLD_PAUSED, DEVICE_LABEL, THEME, TEXT_SIZE, ASK_TO_KEEP, COLLAPSED, LAST_VIEW, TYPING];

/** [UI-23] What is this device's rather than its account's: its name, theme and text size, which a join carries (ADR 140). */
const DEVICE_STATE = LOCAL_STATE.filter((value) => value.scope === 'device');

/** [UI-23] Carries this device's own values into the account `to` (ADR 160): each that reads here; none kept, `to`'s stays. */
export async function carryDeviceState(from: Pick<LocalState, 'get'>, to: Pick<LocalState, 'set' | 'oneAtATime'>): Promise<void> {
  for (const value of DEVICE_STATE) {
    const kept = await readLocal(from, value);
    if (kept !== undefined) await writeLocal(to, value, kept);
  }
}
