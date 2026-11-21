// [SYNC-19] This device's relay (ADR 137 decision 2): kept on each device in its LocalState ([DATA-13]), never
// synced, since a new device needs it before anything syncs. None set: the device is local-only. [UI-78] Whether
// sync is paused here, kept with it as one value (ADR 160).
import { isRecord } from '@cinnabar/filter';
import type { LocalState } from '@cinnabar/storage/adapter';
import { CoreError } from './context';
import { localValue, readLocal, updateLocal, writeLocal } from './local-value';
import { THIS_MACHINE_HOSTS } from './relay-hosts';
const THIS_MACHINE = new Set<string>(THIS_MACHINE_HOSTS);

/**
 * [SYNC-19] What the sync engine (Evolu 8.26's `RelayUrl`, B-100's review F1) takes of a relay's host, port and path: each
 * part of the host 1 to 63 characters, 253 in all; not port 0; their characters. An address it refuses made the app throw
 * at start-up, so the reader refuses it first; `tests/integration/relay-rule.test.ts` runs a list through both rules.
 */
function engineTakes(url: URL): boolean {
  const labels = url.hostname.replace(/\.$/, '').split('.');
  return (
    labels.join('.').length <= 253 &&
    labels.every((l) => l.length >= 1 && l.length <= 63) &&
    url.port !== '0' &&
    /^(?:\[[\d:a-f]+\]|[\w!$&'()*+,.;=~-]+)$/u.test(url.hostname) &&
    /^(?:[\w!$&'()*+,./:;=@~-]|%[\dA-Fa-f]{2})*$/u.test(url.pathname)
  );
}

/**
 * [SYNC-19] Why `text` can't be this device's relay, or null: a `wss://` address (or `ws://` to this
 * machine), and no query, fragment, `=`, user or password, since the app adds the owner id as the query and the
 * relay reads it as what follows the first `=` (B-18).
 */
export function relayProblem(text: string): string | null {
  let url: URL;
  try {
    url = new URL(text.trim());
  } catch {
    return 'A relay is an address such as wss://sync.example.com.';
  }
  if (url.protocol === 'ws:' && !THIS_MACHINE.has(url.hostname))
    return 'A relay on another machine needs wss://, which is encrypted.';
  if (url.protocol !== 'wss:' && url.protocol !== 'ws:') return 'A relay’s address starts with wss://.';
  if (/[?#@=]/.test(text) || url.username || url.password)
    return 'A relay’s address has no ?, #, = or user name: the app adds what the relay needs.';
  if (!engineTakes(url)) return 'A relay’s address has a host name, port or path the sync engine can’t use.';
  return null;
}

/** The relay as kept and used: what the person typed, trimmed. */
const asStored = (text: string) => text.trim();

const readRelayText = (v: unknown) => (typeof v === 'string' && relayProblem(v) === null ? asStored(v) : undefined);

/** [SYNC-19] [UI-78] How this device syncs: through its relay, paused or not. */
export interface SyncSetup {
  relay: string;
  paused: boolean;
}

/**
 * ADR 160: the relay and the pause, one value, so no order of two writes can leave a pause without its relay;
 * `null`: none, local-only. One kept that isn't a relay reads as none (lesson 6); only a kept `true` pauses.
 */
export const SYNC = localValue<SyncSetup | null>('sync', 'account', (v) => {
  if (!isRecord(v)) return null;
  const relay = readRelayText(v.relay);
  return relay === undefined ? null : { relay, paused: v.paused === true };
});
/** ADR 160 decision 4: the relay and the pause as kept before they were one value, read only while `SYNC` never was written. */
export const OLD_RELAY = localValue<string>('relay', 'account', readRelayText);
export const OLD_PAUSED = localValue<true>('syncPaused', 'account', (v) => (v === true ? true : undefined));

/** [UI-78] The relay this device connects through: none while it is local-only or paused (ADR 167 decision 2). */
export const connectionFor = (sync: SyncSetup | null): string | null => (sync && !sync.paused ? sync.relay : null);

/** [SYNC-19] [UI-78] How this device syncs, or null when it is local-only. */
export async function readSync(local: Pick<LocalState, 'get'>): Promise<SyncSetup | null> {
  const kept = await readLocal(local, SYNC);
  if (kept !== undefined) return kept;
  const relay = await readLocal(local, OLD_RELAY);
  return relay === undefined ? null : { relay, paused: (await readLocal(local, OLD_PAUSED)) === true };
}

/** [SYNC-19] [UI-23] Sets this device's relay, unpaused (ADR 160), or forgets it and its pause (`null`: local-only). Returns the relay kept. */
export async function setRelay(local: Pick<LocalState, 'set' | 'oneAtATime'>, text: string): Promise<string>;
export async function setRelay(local: Pick<LocalState, 'set' | 'oneAtATime'>, text: null): Promise<null>;
export async function setRelay(
  local: Pick<LocalState, 'set' | 'oneAtATime'>,
  text: string | null,
): Promise<string | null> {
  if (text === null) {
    await writeLocal(local, SYNC, null);
    return null;
  }
  const problem = relayProblem(text);
  if (problem) throw new CoreError(problem);
  await writeLocal(local, SYNC, { relay: asStored(text), paused: false });
  return asStored(text);
}

/** [UI-78] Pauses or resumes sync on this device, the relay kept as it is. Returns how it syncs now: null, and nothing written, when it doesn't. */
export const setSyncPaused = (
  local: Pick<LocalState, 'get' | 'set' | 'oneAtATime'>,
  paused: boolean,
): Promise<SyncSetup | null> =>
  updateLocal(local, SYNC, async () => {
    // `readSync`: the keys kept before `SYNC` too
    const kept = await readSync(local);
    return kept === null ? { answer: null } : { keep: { ...kept, paused }, answer: { ...kept, paused } };
  });
