// [AGENT-31] ADR 250 decisions 1, 21 and 23: the installation's settings (`settings.json`): its name, the relay, the port,
// the hosts and origins it allows, its tokens, whether it checks for a newer agent ([AGENT-46]), and the web app's
// address ([AGENT-49]). A local file the command line writes and the service reads; never
// synced. Read tolerantly: an entry or field this version can't read allows nothing and is written back as found
// (a newer version's, or a hand edit), so editing one token never loses another.
import { instantMs, parsedJson } from '@cinnabar/core';
import { isRecord } from '@cinnabar/filter';

/** [AGENT-31] A token as stored: its secret only as a hash. `preset` is kept as stored: core's `readPreset` reads it. */
export interface TokenEntry {
  id: string;
  name: string;
  preset: unknown;
  ceiling: number;
  /** [AGENT-19] Whether it may be used on a listed public host (through a tunnel). */
  remote: boolean;
  /** SHA-256 of its secret, hex; none once removed. */
  hash: string | null;
  created: string;
  /** [AGENT-25] When it was removed: refused from then on, listed for a day so its steps can still be undone. */
  removed: string | null;
}

/** The settings as this version reads them. */
export interface AgentSettings {
  name: string | null;
  relay: string | null;
  port: number;
  hosts: string[];
  origins: string[];
  tokens: TokenEntry[];
  /** [AGENT-46] Whether the daily check for a newer agent runs: on unless turned off; a value this version can't read, off. */
  updates: boolean;
  /** [AGENT-49] The web app's address (an origin), where `get_task` gives a task's web address too; none unless told, or unreadable. */
  webApp: string | null;
}

/** A settings file: what this version reads of it, and the whole object as stored, which every edit starts from. */
export interface SettingsFile {
  read: AgentSettings;
  /** [AGENT-31] The stored tokens this version can't read (each allows nothing), by their id, else their place ("entry 3"). */
  unreadable: string[];
  stored: Readonly<Record<string, unknown>>;
}

/** The port the service listens on unless the installation sets another. */
export const DEFAULT_PORT = 4791;

/** [AGENT-31] The address a client is given for the service on `port`. */
export const mcpAddress = (port: number): string => `http://127.0.0.1:${port}/mcp`;

const text = (v: unknown): string | null => (typeof v === 'string' && v !== '' ? v : null);
const texts = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : []);
/** A port a service can listen on: a whole number from 1 to 65535. */
export const isPort = (v: unknown): v is number => Number.isInteger(v) && (v as number) > 0 && (v as number) < 65536;

/** A stored token, or null when a field it needs can't be read. */
function readToken(v: unknown): TokenEntry | null {
  if (!isRecord(v)) return null;
  const { id, name, ceiling, remote, hash, created, removed } = v;
  if (!text(id) || !text(name) || !text(created) || typeof remote !== 'boolean') return null;
  if (!Number.isSafeInteger(ceiling) || (ceiling as number) < 1) return null;
  const live = removed === undefined || removed === null;
  if (live ? !(typeof hash === 'string' && /^[0-9a-f]{64}$/.test(hash)) : !text(removed)) return null;
  return {
    id: id as string,
    name: name as string,
    preset: v['preset'],
    ceiling: ceiling as number,
    remote,
    hash: live ? (hash as string) : null,
    created: created as string,
    removed: live ? null : (removed as string),
  };
}

/** [AGENT-19] [AGENT-49] An origin as the installation lists it (a web app's address too), or why not: `https://name` (or `http://`), exactly as browsers send it. */
export function originProblem(text: string): string | null {
  const ok = /^https?:\/\/[a-z0-9.-]+(?::\d{1,5})?$/.test(text) && !text.endsWith('.');
  return ok
    ? null
    : 'An origin is a scheme and a host, such as https://claude.ai: lower case, no path or trailing slash.';
}

/** [AGENT-49] A stored web app's address, or null when there is none or it isn't an origin (a hand edit's): no address made from it. */
const webAppOf = (v: unknown): string | null => {
  const origin = text(v);
  return origin !== null && originProblem(origin) === null ? origin : null;
};

/** [AGENT-31] The settings an installation starts with. */
export const NEW_SETTINGS: Readonly<Record<string, unknown>> = {
  port: DEFAULT_PORT,
  hosts: [],
  origins: [],
  tokens: [],
};

/** [AGENT-31] A settings file's text read tolerantly, or why it can't be read at all (not JSON, not an object). */
export function readSettings(fileText: string): SettingsFile | { problem: string } {
  const parsed = parsedJson(fileText);
  if (!parsed) return { problem: 'settings.json isn’t JSON.' };
  const stored = parsed.value;
  if (!isRecord(stored)) return { problem: 'settings.json doesn’t hold an object.' };
  const tokens = Array.isArray(stored['tokens']) ? stored['tokens'] : [];
  const read = tokens.flatMap((t) => readToken(t) ?? []);
  const unreadable = tokens.flatMap((t, i) =>
    readToken(t) ? [] : [(isRecord(t) && text(t['id'])) || `entry ${i + 1}`],
  );
  return {
    stored,
    unreadable,
    read: {
      name: text(stored['name']),
      relay: text(stored['relay']),
      port: isPort(stored['port']) ? stored['port'] : DEFAULT_PORT,
      hosts: texts(stored['hosts']),
      origins: texts(stored['origins']),
      tokens: read,
      updates: stored['updates'] === undefined || stored['updates'] === true, // a value it can't read asks nothing
      webApp: webAppOf(stored['webApp']),
    },
  };
}

/** [AGENT-31] The file's text for `stored`, as the command line writes it. */
export const settingsText = (stored: Readonly<Record<string, unknown>>): string =>
  `${JSON.stringify(stored, null, 2)}\n`;

/** The stored tokens, each as found. */
const storedTokens = (stored: Readonly<Record<string, unknown>>): unknown[] =>
  Array.isArray(stored['tokens']) ? stored['tokens'] : [];

/** `stored` with a token appended. */
export const withTokenAdded = (
  stored: Readonly<Record<string, unknown>>,
  entry: TokenEntry,
): Readonly<Record<string, unknown>> => ({ ...stored, tokens: [...storedTokens(stored), entry] });

/**
 * `stored` with the token this version reads whose id is `id` changed by `patch`, its other fields (a newer version's too)
 * kept; every other entry, one it can't read with the same id included, kept as found.
 */
export const withTokenChanged = (
  stored: Readonly<Record<string, unknown>>,
  id: string,
  patch: Partial<TokenEntry>,
): Readonly<Record<string, unknown>> => ({
  ...stored,
  tokens: storedTokens(stored).map((t) => (isRecord(t) && readToken(t)?.id === id ? { ...t, ...patch } : t)),
});

/**
 * [AGENT-25] `stored` without the removed tokens listed for longer than `keepMs` before `now`; every other entry as found,
 * one whose time of removal isn't a time included.
 */
export const withoutOldRemoved = (
  stored: Readonly<Record<string, unknown>>,
  now: number,
  keepMs: number,
): Readonly<Record<string, unknown>> => ({
  ...stored,
  tokens: storedTokens(stored).filter((t) => {
    const token = readToken(t);
    return !token || stillListed(token, now, keepMs);
  }),
});

/**
 * [AGENT-25] Whether a token is still listed at `now`: live, or removed no longer than `keepMs` before (one whose time
 * of removal isn't a time stays).
 */
export function stillListed(token: Pick<TokenEntry, 'removed'>, now: number, keepMs: number): boolean {
  const age = token.removed ? now - instantMs(token.removed) : NaN;
  return !(age > keepMs);
}

/**
 * [AGENT-19] `stored` with `value` added to or removed from its listed hosts or origins (checked by `hostProblem` or
 * `originProblem` before), a host in lower case; whatever else the list holds is kept as found.
 */
export function withListed(
  stored: Readonly<Record<string, unknown>>,
  list: 'hosts' | 'origins',
  value: string,
  listed: boolean,
): Readonly<Record<string, unknown>> {
  const entry = list === 'hosts' ? value.toLowerCase() : value;
  const found = Array.isArray(stored[list]) ? (stored[list] as unknown[]) : [];
  const others = found.filter((v) => v !== entry);
  return { ...stored, [list]: listed ? [...others, entry] : others };
}

/** [AGENT-31] The lowest port `port set` takes: below it a port is the system's, which the service's user can't open. */
const MIN_PORT = 1024;

/** [AGENT-31] Why `text` can't be the service's port, or null: a whole number from `MIN_PORT` to 65535. */
export function portProblem(text: string): string | null {
  const n = /^\d+$/.test(text) ? Number(text) : NaN;
  return isPort(n) && n >= MIN_PORT ? null : `A port is a whole number from ${MIN_PORT} to 65535: not “${text}”.`;
}

/** [AGENT-31] `stored` with the service's port set (checked by `portProblem` before). */
export const withPort = (
  stored: Readonly<Record<string, unknown>>,
  port: number,
): Readonly<Record<string, unknown>> => ({
  ...stored,
  port,
});

/** [AGENT-46] `stored` with the check for a newer agent turned on or off. */
export const withUpdates = (
  stored: Readonly<Record<string, unknown>>,
  on: boolean,
): Readonly<Record<string, unknown>> => ({ ...stored, updates: on });

/** [AGENT-49] `stored` with the web app's address set (checked by `originProblem` before), or forgotten (null). */
export function withWebApp(
  stored: Readonly<Record<string, unknown>>,
  origin: string | null,
): Readonly<Record<string, unknown>> {
  const { webApp: _forgotten, ...rest } = stored;
  return origin === null ? rest : { ...rest, webApp: origin };
}
