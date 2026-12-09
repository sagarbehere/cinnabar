// [AGENT-32] ADR 250 decisions 20 and 24: an installation's one folder, readable only by its user, and the files in it,
// each written whole to a new file and then put in place, so no other user or half-written file is ever seen.
import { randomBytes } from 'node:crypto';
import { chmodSync, closeSync, fsyncSync, mkdirSync, openSync, renameSync, rmSync, statSync, writeSync } from 'node:fs';
import { join } from 'node:path';
import { AGENT_SYSTEM_USER, APP_DISPLAY_NAME } from '@cinnabar/core/app-info';

/** What decides the default folder: the platform, the person's home and the environment. */
export interface FolderHost {
  platform: NodeJS.Platform;
  home: string;
  env: Readonly<Record<string, string | undefined>>;
}

/** [AGENT-32] The installation's folder: the one given (`--dir`, else `CINNABAR_AGENT_DIR`), else the platform's per-user data folder. */
export function agentFolder(given: string | undefined, host: FolderHost): string {
  const chosen = given ?? host.env['CINNABAR_AGENT_DIR'];
  if (chosen) return chosen;
  if (host.platform === 'darwin') return join(host.home, 'Library', 'Application Support', `${APP_DISPLAY_NAME} Agent`);
  return join(host.env['XDG_DATA_HOME'] || join(host.home, '.local', 'share'), AGENT_SYSTEM_USER);
}

/** Bits that let anyone but the owner read, write or enter. */
const OTHERS = 0o077;

/**
 * [AGENT-32] Makes the folder (0700) if it is missing, or checks an existing one: refused, with the reason, when another
 * user owns it or others may use it, since it will hold the account's phrase.
 */
export function prepareFolder(dir: string, uid: number): void {
  const found = statSync(dir, { throwIfNoEntry: false });
  if (!found) {
    mkdirSync(dir, { recursive: true, mode: 0o700 });
    chmodSync(dir, 0o700); // recursive makes the parents with the umask's mode; the folder itself is set exactly
    return;
  }
  if (!found.isDirectory()) throw new Error(`${dir} isn’t a folder.`);
  if (found.uid !== uid) throw new Error(`${dir} belongs to another user: the agent keeps its folder to its own user.`);
  if (found.mode & OTHERS)
    throw new Error(`Others can use ${dir}: make it the user’s alone (chmod 700) or choose another folder.`);
}

/** The end of a file `writePrivateFile` is still writing, before it is renamed into place. */
const TEMPORARY_SUFFIX = '.tmp';

/**
 * [AGENT-33] Whether `name` is a file `writePrivateFile` left while writing `of` (a process killed before its rename):
 * `<of>.<12 hex digits>.tmp`, holding what `of` would have held.
 */
export const isTemporaryOf = (name: string, of: string): boolean =>
  name.startsWith(`${of}.`) && new RegExp(`^\\.[0-9a-f]{12}\\${TEMPORARY_SUFFIX}$`).test(name.slice(of.length));

/**
 * [AGENT-32] Writes `text` to `path` whole: to a new file only the user can read, flushed to the disk, then renamed over
 * the old one, so a crash leaves the old file or the new one, never an empty one.
 */
export function writePrivateFile(path: string, text: string): void {
  const temporary = `${path}.${randomBytes(6).toString('hex')}${TEMPORARY_SUFFIX}`;
  try {
    const fd = openSync(temporary, 'wx', 0o600);
    try {
      writeSync(fd, text);
      fsyncSync(fd);
    } finally {
      closeSync(fd);
    }
    renameSync(temporary, path);
  } catch (error) {
    rmSync(temporary, { force: true });
    throw error;
  }
}
