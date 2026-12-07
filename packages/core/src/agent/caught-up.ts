// [AGENT-36] ADR 250 decision 23: until the agent's replica has caught up with the account once, its tools answer that it
// is still catching up. That it has is kept on the agent's device, so a restart while offline doesn't go back to it.
import type { LocalState, SyncStatus } from '@cinnabar/storage/adapter';
import { localValue, readLocal, writeLocal } from '../local-value';

/** [AGENT-36] When the agent's replica first finished a sync of the account (an instant), kept on its device. */
export const AGENT_CAUGHT_UP = localValue<string>('agentCaughtUp', 'account', (v) =>
  typeof v === 'string' ? v : undefined,
);

/** [AGENT-36] What every tool answers until then. */
export const CATCHING_UP_TEXT = 'Still catching up with the account: try again in a minute.';

/** [AGENT-36] Whether the replica has caught up with the account once. */
export const hasCaughtUp = async (local: Pick<LocalState, 'get'>): Promise<boolean> =>
  (await readLocal(local, AGENT_CAUGHT_UP)) !== undefined;

/** [AGENT-36] Keeps that the replica has caught up, the first time a sync status says it has; true once it has. */
export async function noteCaughtUp(local: LocalState, status: SyncStatus, now: string): Promise<boolean> {
  if (await hasCaughtUp(local)) return true;
  if (status.state !== 'synced') return false;
  await writeLocal(local, AGENT_CAUGHT_UP, now);
  return true;
}
