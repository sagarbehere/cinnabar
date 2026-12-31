/**
 * Temporary folders (ADR 163): the one maker of a folder, and a test run's own temporary folder, which must be
 * empty when the run ends. Tests take theirs through `tests/setup/test-dir.ts`.
 */
import { mkdtempSync, readdirSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

/** A folder removed, with everything in it, when disposed (`using`). */
export interface TempDir extends Disposable {
  readonly path: string;
}

/** A new folder `cinnabar-<name>-*` in the temporary folder. */
export function tempDir(name: string): TempDir {
  const path = mkdtempSync(join(tmpdir(), `cinnabar-${name}-`));
  return { path, [Symbol.dispose]: () => rmSync(path, { recursive: true, force: true }) };
}

/**
 * A new folder `cinnabar-<name>-*` whose path is at most `maxBytes` long: in the temporary folder when it fits, else in
 * the system's `/tmp`, for a path with a hard limit (a Unix socket's: 104 bytes on macOS, whose per-user temporary
 * folder, a test run's folder inside it, is too deep). Removed, with everything in it, when disposed.
 */
export function tempDirWithin(name: string, maxBytes: number): TempDir {
  const fits = Buffer.byteLength(join(tmpdir(), `cinnabar-${name}-XXXXXX`), 'utf8') <= maxBytes;
  const path = mkdtempSync(join(fits ? tmpdir() : '/tmp', `cinnabar-${name}-`));
  return { path, [Symbol.dispose]: () => rmSync(path, { recursive: true, force: true }) };
}

/** The variables Node and the tools read for the temporary folder (`os.tmpdir()` reads them on every call). */
const TEMP_VARS = ['TMPDIR', 'TMP', 'TEMP'] as const;

/** Points the temporary folder of this process, and of what it starts from now, at `dir`; the result puts it back. */
export function redirectTemp(dir: string): () => void {
  const before = TEMP_VARS.map((v) => [v, process.env[v]] as const);
  for (const v of TEMP_VARS) process.env[v] = dir;
  return () => {
    for (const [v, value] of before) {
      if (value === undefined) delete process.env[v];
      else process.env[v] = value;
    }
  };
}

/**
 * What tools keep in the temporary folder on purpose, reused between their runs: tsx's (`tsx-<uid>`, `tsx-cache-<uid>`) and Node's
 * compile cache, which tsx turns on. In a run's folder they are made again once per run, and removed with it unreported.
 */
const TOOL_CACHES: readonly RegExp[] = [/^tsx-(?:cache-)?\d+$/, /^node-compile-cache$/];

/** The process of a run folder, from its name (`cinnabar-run-<pid>-*`); null for any other folder. */
export function runFolderPid(folder: string): number | null {
  const m = /^cinnabar-run-(\d+)-/.exec(folder);
  return m ? Number(m[1]) : null;
}

/** Whether a process is running: signal 0 checks without signalling; only ESRCH says there is none (EPERM is another user's). */
export function isRunning(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch (e) {
    const code = (e as NodeJS.ErrnoException).code;
    if (code === 'EPERM') return true;
    if (code === 'ESRCH') return false;
    throw e;
  }
}

/** The run folders among `folders` whose process is gone: a killed run's, which the next run removes. */
export function deadRunFolders(folders: readonly string[], running: (pid: number) => boolean = isRunning): string[] {
  return folders.filter((f) => {
    const pid = runFolderPid(f);
    return pid !== null && pid !== process.pid && !running(pid);
  });
}

/**
 * ADR 163 decision 1: removes the folders of runs whose process is gone, makes this run's own temporary folder and
 * points the temporary-folder variables at it, so the workers, browsers and processes the run starts inherit it.
 * The returned `finish` puts the variables back and removes the folder; it throws, naming them, if anything but a
 * tool's cache was left in it.
 */
export function startTestRun(): () => void {
  const outer = tmpdir();
  // Another user's (a shared /tmp) isn't ours to remove; a platform without user ids has only ours.
  const mine = (f: string) => process.getuid === undefined || statSync(join(outer, f)).uid === process.getuid();
  for (const f of deadRunFolders(readdirSync(outer)).filter(mine))
    rmSync(join(outer, f), { recursive: true, force: true });
  const dir = mkdtempSync(join(outer, `cinnabar-run-${process.pid}-`));
  const restore = redirectTemp(dir);
  return () => {
    restore();
    const left = readdirSync(dir)
      .filter((f) => !TOOL_CACHES.some((c) => c.test(f)))
      .sort();
    rmSync(dir, { recursive: true, force: true });
    if (left.length)
      throw new Error(`The run left ${left.length} in its temporary folder (ADR 163), removed now: ${left.join(', ')}`);
  };
}
