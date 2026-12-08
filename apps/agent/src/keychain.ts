// [AGENT-44] [AGENT-31] A token's secret in the person's login Keychain on the Mac, for the bridge to read: an item of
// the service `Cinnabar Agent`, its account the token's name, tied to its installation by the folder's path (the
// item's generic attribute), so two installations' tokens of one name never meet. Through `/usr/bin/security`: the add
// on its standard input (`security -i`), so the secret is never an argument another process could see.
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

/** The installation's secrets in the Keychain. */
export interface Keychain {
  /** Keeps `secret` as the token `name`'s, replacing one there; checked by reading it back. */
  store: (name: string, secret: string) => void;
  /** The token `name`'s secret, or null when the Keychain holds none. */
  read: (name: string) => string | null;
  /** Deletes the token `name`'s secret, if it is there. */
  remove: (name: string) => void;
  /** Deletes every secret of this installation: its tokens' names as stored no longer matter. */
  removeAll: () => void;
}

/** The words for a name `security -i` can't take: its command is one line. */
const nameProblem = (name: string): string | null =>
  // eslint-disable-next-line no-control-regex -- the control characters are exactly what a line can't hold
  /[\u0000-\u001f\u007f]/.test(name)
    ? `The token’s name holds a line break or another control character, which the Keychain’s command can’t take: rename it with token remove and token add.`
    : null;

/** A word as `security -i` reads one: in double quotes, a backslash or a quote escaped. */
const quoted = (word: string) => `"${word.replace(/[\\"]/g, (c) => `\\${c}`)}"`;

/** [AGENT-44] The line `security -i` reads to keep `secret` as the token `name`'s of the installation at `folder`. */
export function addCommand(folder: string, name: string, secret: string): string {
  const q = quoted;
  return `add-generic-password -U -s ${q(KEYCHAIN_SERVICE)} -a ${q(name)} -G ${q(folder)} -w ${q(secret)}\n`;
}

/** The arguments matching the installation's items, the token `name`'s alone when given. */
const matching = (folder: string, name?: string) => [
  '-s',
  KEYCHAIN_SERVICE,
  ...(name === undefined ? [] : ['-a', name]),
  '-G',
  folder,
];

/** An error for a run of `security` that failed, by its exit code and its own words (which hold no secret). */
const failed = (doing: string, run: SecurityRun) =>
  new Error(`The Keychain couldn’t ${doing} (security’s exit ${run.status}): ${run.stderr.trim()}`);

/** [AGENT-44] The Keychain of the installation at `folder`, through `run`. */
export function keychainOf(folder: string, run: RunSecurity): Keychain {
  const read = (name: string): string | null => {
    const r = run(['find-generic-password', ...matching(folder, name), '-w']);
    if (r.status === NOT_FOUND) return null;
    if (r.status !== 0) throw failed('read the token’s secret', r);
    return r.stdout.replace(/\n$/, '');
  };
  const removeOne = (name?: string): boolean => {
    const r = run(['delete-generic-password', ...matching(folder, name)]);
    if (r.status === NOT_FOUND) return false;
    if (r.status !== 0) throw failed('delete a token’s secret', r);
    return true;
  };
  return {
    store: (name, secret) => {
      const problem = nameProblem(name);
      if (problem) throw new Error(problem);
      const r = run(['-i'], addCommand(folder, name, secret));
      if (r.status !== 0) throw failed('keep the token’s secret', r);
      // `security -i` reads its line as it does: the secret read back is the proof it kept what was given
      if (read(name) !== secret) throw new Error('The Keychain didn’t keep the token’s secret as given.');
    },
    read,
    remove: (name) => void removeOne(name),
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
