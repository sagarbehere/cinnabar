// [SYNC-19] This device's relay (ADR 137 decision 2): kept on each device in its LocalState ([DATA-13]), never
// synced, since a new device needs it before anything syncs. None set: the device is local-only. [UI-78] Whether
// sync is paused here, kept beside it.
import type { LocalState } from '@cinnabar/storage/adapter';
import { CoreError } from './context';

/** The LocalState key the relay is kept under. */
const RELAY_KEY = 'relay';
/**
 * The hosts a `ws://` relay may name: this machine only; anywhere else the connection is encrypted (`wss://`). Not
 * `[::1]`: a CSP source can't name an IPv6 address, and `localhost` reaches it too. Every build's policy allows these
 * (`scripts/lib/csp.ts`).
 */
export const THIS_MACHINE_HOSTS = ['localhost', '127.0.0.1'] as const;
const THIS_MACHINE = new Set<string>(THIS_MACHINE_HOSTS);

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
  if (url.protocol === 'ws:' && !THIS_MACHINE.has(url.hostname)) return 'A relay on another machine needs wss://, which is encrypted.';
  if (url.protocol !== 'wss:' && url.protocol !== 'ws:') return 'A relay’s address starts with wss://.';
  if (/[?#@=]/.test(text) || url.username || url.password) return 'A relay’s address has no ?, #, = or user name: the app adds what the relay needs.';
  return null;
}

/** The relay as kept and used: what the person typed, trimmed. */
const asStored = (text: string) => text.trim();

/** [SYNC-19] This device's relay, or undefined when none is set, or the stored one isn't one (lesson 6): then local-only. */
export async function readRelay(local: Pick<LocalState, 'get'>): Promise<string | undefined> {
  const stored = await local.get<unknown>(RELAY_KEY);
  return typeof stored === 'string' && relayProblem(stored) === null ? asStored(stored) : undefined;
}

/** [SYNC-19] Sets this device's relay, or clears it (`null`: local-only). Returns what is kept. */
export async function setRelay(local: Pick<LocalState, 'set'>, text: string): Promise<string>;
export async function setRelay(local: Pick<LocalState, 'set'>, text: null): Promise<null>;
export async function setRelay(local: Pick<LocalState, 'set'>, text: string | null): Promise<string | null> {
  if (text === null) {
    await local.set(RELAY_KEY, null);
    return null;
  }
  const problem = relayProblem(text);
  if (problem) throw new CoreError(problem);
  await local.set(RELAY_KEY, asStored(text));
  return asStored(text);
}

/** The LocalState key the pause is kept under ([UI-78]). */
const PAUSED_KEY = 'syncPaused';

/** [UI-78] Whether sync is paused on this device (ADR 145): only a kept `true` is; anything else reads as not (lesson 6). */
export async function readSyncPaused(local: Pick<LocalState, 'get'>): Promise<boolean> {
  return (await local.get<unknown>(PAUSED_KEY)) === true;
}

/** [UI-78] Pauses or resumes sync on this device. */
export const setSyncPaused = (local: Pick<LocalState, 'set'>, paused: boolean): Promise<void> => local.set(PAUSED_KEY, paused);
