// [AGENT-44] [AGENT-31] A token's secret in the person's login Keychain on the Mac, for the bridge to read: an item of
// the service `Cinnabar Agent`, its account the token's id (the Keychain's own key for an item is its service and
// account, so an id, never a name two installations may share), its label naming the token for Keychain Access, and the
// installation's folder as its generic attribute, so `forget` finds all of its own (`security` filters by it only when
// no account is given, as `removeAll` asks; an id is unique anyway). Through `/usr/bin/security`: the
// add on its standard input (`security -i`), so the secret is never an argument another process could see.
import { APP_DISPLAY_NAME } from '@cinnabar/core/app-info';
import { spawnSync } from 'node:child_process';

/** The Keychain items' service: what Keychain Access and its questions show. */
export const KEYCHAIN_SERVICE = `${APP_DISPLAY_NAME} Agent`;

/** `security`'s exit code when no item matches. */
const NOT_FOUND = 44;

/** What a run of `security` gave back. */
export interface SecurityRun {
  status: number | null;
  stdout: string;
  stderr: string;
}

/** Runs `security` with `argv`, `input` on its standard input. */
export type RunSecurity = (argv: readonly string[], input?: string) => SecurityRun;

/** [AGENT-44] Where there is no Keychain: Linux, which has no Claude Desktop either. */
export const NO_KEYCHAIN_TEXT = 'There’s no Keychain here: the Keychain and the bridge are the Mac’s.';

/** [AGENT-44] How a client reaches the service on Linux, where there's no bridge. */
export const LINUX_CLIENT_TEXT = 'On Linux, give a client the HTTP address (status says it) and the secret.';

/** A token as its Keychain item names it. */
export interface KeptToken {
  id: string;
  name: string;
}

/** The installation's secrets in the Keychain, each by its token's id. */
export interface Keychain {
  /** Keeps `secret` as the token's, replacing one there; checked by reading it back. */
  store: (token: KeptToken, secret: string) => void;
  /** The token `id`'s secret, or null when the Keychain holds none. */
  read: (id: string) => string | null;
  /** Deletes the token `id`'s secret, if it is there. */
  remove: (id: string) => void;
  /** Deletes every secret of this installation, whatever its tokens are now. */
  removeAll: () => void;
}

/** The item's label: the token's name, on one line (`security -i` reads one command a line). */
// eslint-disable-next-line no-control-regex -- the control characters are exactly what a line can't hold
const labelOf = (name: string) => `${KEYCHAIN_SERVICE}: ${name.replace(/[\u0000-\u001f\u007f]/g, ' ')}`;

/** A word as `security -i` reads one: in double quotes, a backslash or a quote escaped. */
const quoted = (word: string) => `"${word.replace(/[\\"]/g, (c) => `\\${c}`)}"`;

/** [AGENT-44] The line `security -i` reads to keep `secret` as `token`'s, of the installation at `folder`. */
export function addCommand(folder: string, token: KeptToken, secret: string): string {
  const q = quoted;
  const named = `-s ${q(KEYCHAIN_SERVICE)} -a ${q(token.id)} -l ${q(labelOf(token.name))} -G ${q(folder)}`;
  return `add-generic-password -U ${named} -w ${q(secret)}\n`;
}

/** The arguments matching the installation's items, the token `id`'s alone when given. */
const matching = (folder: string, id?: string) => [
  '-s',
  KEYCHAIN_SERVICE,
  ...(id === undefined ? [] : ['-a', id]),
  '-G',
  folder,
];

/** An error for a run of `security` that failed, by its exit code and its own words (which hold no secret). */
const failed = (doing: string, run: SecurityRun) =>
  new Error(`The Keychain couldn’t ${doing} (security’s exit ${run.status}): ${run.stderr.trim()}`);

/** [AGENT-44] The Keychain of the installation at `folder`, through `run`. */
export function keychainOf(folder: string, run: RunSecurity): Keychain {
  const read = (id: string): string | null => {
    const r = run(['find-generic-password', ...matching(folder, id), '-w']);
    if (r.status === NOT_FOUND) return null;
    if (r.status !== 0) throw failed('read the token’s secret', r);
    return r.stdout.replace(/\n$/, '');
  };
  const removeOne = (id?: string): boolean => {
    const r = run(['delete-generic-password', ...matching(folder, id)]);
    if (r.status === NOT_FOUND) return false;
    if (r.status !== 0) throw failed('delete a token’s secret', r);
    return true;
  };
  return {
    store: (token, secret) => {
      const r = run(['-i'], addCommand(folder, token, secret));
      if (r.status !== 0) throw failed('keep the token’s secret', r);
      // `security -i` reads its line as it does: the secret read back is the proof it kept what was given
      if (read(token.id) !== secret) throw new Error('The Keychain didn’t keep the token’s secret as given.');
    },
    read,
    remove: (id) => void removeOne(id),
    removeAll: () => {
      while (removeOne()); // each run deletes one matching item
    },
  };
}

/** `security` itself, the one the system ships. */
export const runSecurity: RunSecurity = (argv, input) => {
  const r = spawnSync('/usr/bin/security', argv, { input: input ?? '', encoding: 'utf8' });
  if (r.error) throw r.error;
  return { status: r.status, stdout: r.stdout, stderr: r.stderr };
};
