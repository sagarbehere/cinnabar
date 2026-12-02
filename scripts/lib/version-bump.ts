/**
 * A release's version commit counts as no change for the full run and the deploy gates (the owner, 2026-12-01): a
 * commit that only moves the app's version in its one place and its copies (docs/runbooks.md, "Mac releases", step 1)
 * changes no behaviour a full run could catch; the tests that read the version run in verify:fast. Judged by content,
 * never by path alone: each changed line must be its file's own version line, the old version replaced by the new, and
 * nothing else.
 */

/** Where the app's version is set (`APP_VERSION`). */
export const VERSION_SOURCE = 'packages/core/src/app-info.ts';

/**
 * Where a file holds the app's version: the version a line holds when it is that file's own version line (the line and
 * what is around it, as the file writes it), else null. Only these lines may move in a version bump: another line at the
 * same version (a dependency, a second constant) or holding it inside a longer one (`10.9.0`) never does.
 */
type VersionLine = (lines: readonly string[], i: number) => string | null;

const matched = (re: RegExp, line: string | undefined): string | null =>
  line === undefined ? null : (re.exec(line)?.[1] ?? null);

/** The section a TOML line is in: the last `[…]` header above it. */
const tomlSection = (lines: readonly string[], i: number): string | undefined =>
  lines.slice(0, i).findLast((l) => /^\[/.test(l));

const PLIST_KEYS = ['\t<key>CFBundleShortVersionString</key>', '\t<key>CFBundleVersion</key>'];

/** Each version file's own version line, and how many it holds: a key written in another form is then missed, not skipped. */
const VERSION_LINES: Readonly<Record<string, { own: VersionLine; count: number }>> = {
  'packages/core/src/app-info.ts': {
    own: (l, i) => matched(/^export const APP_VERSION = '([^']+)';$/, l[i]),
    count: 1,
  },
  'apps/app/src-tauri/tauri.conf.json': { own: (l, i) => matched(/^ {2}"version": "([^"]+)",$/, l[i]), count: 1 },
  'apps/app/src-tauri/Cargo.toml': {
    own: (l, i) => (tomlSection(l, i) === '[package]' ? matched(/^version = "([^"]+)"$/, l[i]) : null),
    count: 1,
  },
  'apps/app/src-tauri/Cargo.lock': {
    own: (l, i) => (l[i - 1] === 'name = "cinnabar"' ? matched(/^version = "([^"]+)"$/, l[i]) : null),
    count: 1,
  },
  'apps/app/src-tauri/gen/apple/cinnabar_iOS/Info.plist': {
    own: (l, i) => (PLIST_KEYS.includes(l[i - 1] ?? '') ? matched(/^\t<string>([^<]+)<\/string>$/, l[i]) : null),
    count: PLIST_KEYS.length,
  },
  'apps/app/src-tauri/gen/apple/project.yml': {
    own: (l, i) =>
      matched(/^ +CFBundleShortVersionString: (\S+)$/, l[i]) ?? matched(/^ +CFBundleVersion: "([^"]+)"$/, l[i]),
    count: 2,
  },
};

/** Its copies, which the builds read: the version is written in each as it is in `VERSION_SOURCE`. */
export const VERSION_COPIES: readonly string[] = Object.keys(VERSION_LINES).filter((p) => p !== VERSION_SOURCE);

const VERSION_FILES: readonly string[] = Object.keys(VERSION_LINES);

/** The versions a version file's text holds on its own version lines (`VERSION_LINES`), in order; none for another file. */
export function versionsIn(path: string, text: string): string[] {
  const own = VERSION_LINES[path]?.own;
  const lines = text.split('\n');
  return own ? lines.flatMap((_, i) => own(lines, i) ?? []) : [];
}

/** How many version lines a version file holds in the form `VERSION_LINES` reads (0: not a version file). */
export const versionLineCount = (path: string): number => VERSION_LINES[path]?.count ?? 0;

/** The version `app-info.ts`'s text sets, or null when it sets none in the form written there. */
export const readAppVersion = (appInfo: string): string | null => versionsIn(VERSION_SOURCE, appInfo)[0] ?? null;

/** A file's text at a commit, or null where it doesn't exist there. */
export type FileAt = (rev: string, path: string) => string | null;

/**
 * Whether `is` is `was` with only the version moved: line for line, each changed line the file's own version line
 * (`VERSION_LINES`) holding `v.old` before and `v.next` after, the rest of it the same; nothing added or removed.
 */
function onlyVersionMoved(path: string, was: string, is: string, v: { old: string; next: string }): boolean {
  const own = VERSION_LINES[path]?.own;
  const a = was.split('\n');
  const b = is.split('\n');
  if (!own || a.length !== b.length) return false;
  let moved = 0;
  for (let i = 0; i < a.length; i++) {
    if (a[i] === b[i]) continue;
    if (own(a, i) !== v.old || own(b, i) !== v.next || a[i]!.replace(v.old, v.next) !== b[i]) return false;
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
