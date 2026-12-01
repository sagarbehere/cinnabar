/**
 * A release's version commit counts as no change for the full run and the deploy gates (the owner, 2026-12-01): a
 * commit that only moves the app's version in its one place and its copies (docs/runbooks.md, "Mac releases", step 1)
 * changes no behaviour a full run could catch; the tests that read the version run in verify:fast. Judged by content,
 * never by path alone: each changed line must be its old line with the old version replaced by the new, and nothing else.
 */

/** Where the app's version is set (`APP_VERSION`). */
export const VERSION_SOURCE = 'packages/core/src/app-info.ts';

/** Its copies, which the builds read: the version is written in each as it is in `VERSION_SOURCE`. */
export const VERSION_COPIES: readonly string[] = [
  'apps/app/src-tauri/tauri.conf.json',
  'apps/app/src-tauri/Cargo.toml',
  'apps/app/src-tauri/Cargo.lock',
  'apps/app/src-tauri/gen/apple/cinnabar_iOS/Info.plist',
  'apps/app/src-tauri/gen/apple/project.yml',
];

const VERSION_FILES: readonly string[] = [VERSION_SOURCE, ...VERSION_COPIES];

/** The version `app-info.ts`'s text sets, or null when it sets none in the form written there. */
export function readAppVersion(appInfo: string): string | null {
  return /^export const APP_VERSION = '([^'\n]+)';$/m.exec(appInfo)?.[1] ?? null;
}

/** A file's text at a commit, or null where it doesn't exist there. */
export type FileAt = (rev: string, path: string) => string | null;

/** In `Cargo.lock`, which holds every crate's version, the app's own entry: its version line follows this one. */
const LOCK = 'apps/app/src-tauri/Cargo.lock';
const LOCK_APP = 'name = "cinnabar"';

/**
 * Whether `is` is `was` with only the version moved: line for line, each changed line its old line with `v.old` replaced by
 * `v.next`, nothing added or removed; in `Cargo.lock`, only the app's own version line (another crate at the same
 * version keeps its line).
 */
function onlyVersionMoved(path: string, was: string, is: string, v: { old: string; next: string }): boolean {
  const a = was.split('\n');
  const b = is.split('\n');
  if (a.length !== b.length) return false;
  let moved = 0;
  for (let i = 0; i < a.length; i++) {
    if (a[i] === b[i]) continue;
    if (a[i]!.split(v.old).join(v.next) !== b[i]) return false;
    if (path === LOCK && a[i - 1] !== LOCK_APP) return false;
    moved++;
  }
  return moved > 0;
}

/**
 * The paths changed from `from` to `to` (`paths`) with a version bump set aside: when the app's version moved and every
 * version file that changed differs only by it (`onlyVersionMoved`), those files are dropped; else `paths` as given (any
 * other change in a version file, a version that didn't move or doesn't read, a file added or deleted: the full run
 * decides as before).
 */
export function withoutVersionBump(paths: readonly string[], fileAt: FileAt, from: string, to: string): string[] {
  if (!paths.includes(VERSION_SOURCE)) return [...paths];
  const before = fileAt(from, VERSION_SOURCE);
  const after = fileAt(to, VERSION_SOURCE);
  const old = before === null ? null : readAppVersion(before);
  const next = after === null ? null : readAppVersion(after);
  if (old === null || next === null || old === next) return [...paths];
  const only = paths
    .filter((p) => VERSION_FILES.includes(p))
    .every((p) => {
      const was = fileAt(from, p);
      const is = fileAt(to, p);
      return was !== null && is !== null && onlyVersionMoved(p, was, is, { old, next });
    });
  return only ? paths.filter((p) => !VERSION_FILES.includes(p)) : [...paths];
}
