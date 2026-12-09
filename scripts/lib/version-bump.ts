/**
 * A release's version commit counts as no change for the full run and the deploy gates (the owner, 2026-12-01): a
 * commit that only moves the app's version in its one place and its copies, or the agent's in its one place (ADR 253) (docs/runbooks.md, "Mac releases", step 1)
 * changes no behaviour a full run could catch; the tests that read the version run in verify:fast. Judged by content,
 * never by path alone: each changed line must be its file's own version line, the old version replaced by the new, and
 * nothing else.
 */

/** Where the app's version is set (`APP_VERSION`), and the agent's beside it (`AGENT_VERSION`, ADR 253). */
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

/** The versions a version file's text holds on its own version lines (`catalogue`'s, the app's unless given), in order; none for another file. */
export function versionsIn(path: string, text: string, catalogue: Moved['lines'] = VERSION_LINES): string[] {
  const own = catalogue[path]?.own;
  const lines = text.split('\n');
  return own ? lines.flatMap((_, i) => own(lines, i) ?? []) : [];
}

/** How many version lines a version file holds in the form `VERSION_LINES` reads (0: not a version file). */
export const versionLineCount = (path: string): number => VERSION_LINES[path]?.count ?? 0;

/** The version `app-info.ts`'s text sets, or null when it sets none in the form written there. */
export const readAppVersion = (appInfo: string): string | null => versionsIn(VERSION_SOURCE, appInfo)[0] ?? null;

/**
 * ADR 253 decision 1: the agent's own version (`AGENT_VERSION`), set in the app's source file and nowhere else: a bump of
 * it is set aside as the app's is.
 */
const AGENT_VERSION_LINES: Readonly<Record<string, { own: VersionLine; count: number }>> = {
  [VERSION_SOURCE]: { own: (l, i) => matched(/^export const AGENT_VERSION = '([^']+)';$/, l[i]), count: 1 },
};

/** Each version a release bumps on its own: its files' own version lines. */
const BUMPS: readonly Readonly<Record<string, { own: VersionLine; count: number }>>[] = [
  VERSION_LINES,
  AGENT_VERSION_LINES,
];

/** A version that moved from one commit to the next: its own lines, and its version before and after. */
interface Moved {
  lines: Readonly<Record<string, { own: VersionLine; count: number }>>;
  old: string;
  next: string;
}

/** A file's text at a commit, or null where it doesn't exist there. */
export type FileAt = (rev: string, path: string) => string | null;

/**
 * Whether `is` is `was` with only versions moved: line for line, each changed line a moved version's own line in this
 * file (`moved`'s `lines`) holding its old version before and its new one after, the rest of it the same; nothing added
 * or removed.
 */
function onlyVersionsMoved(path: string, was: string, is: string, moved: readonly Moved[]): boolean {
  const a = was.split('\n');
  const b = is.split('\n');
  if (a.length !== b.length) return false;
  let count = 0;
  for (let i = 0; i < a.length; i++) {
    if (a[i] === b[i]) continue;
    const own = (m: Moved) => m.lines[path]?.own;
    const by = moved.find((m) => own(m)?.(a, i) === m.old && own(m)?.(b, i) === m.next);
    if (!by || a[i]!.replace(by.old, by.next) !== b[i]) return false;
    count++;
  }
  return count > 0;
}

/** The version `lines` sets in its source's text, or null when it sets none in the form written there. */
const versionOf = (lines: Moved['lines'], text: string | null): string | null =>
  text === null ? null : (versionsIn(VERSION_SOURCE, text, lines)[0] ?? null);

/** ADR 253: the agent's version `app-info.ts`'s text sets, or null when it sets none in the form written there. */
export const readAgentVersion = (appInfo: string): string | null => versionOf(AGENT_VERSION_LINES, appInfo);

/**
 * The paths changed from `from` to `to` (`paths`) with a version bump set aside: when a version moved (the app's, the
 * agent's, or both) and every version file of the versions that moved changed only by them (`onlyVersionsMoved`), those
 * files are dropped; else `paths` as given (any other change in a version file, a version that didn't move or doesn't
 * read, a file added or deleted: the full run decides as before).
 */
export function withoutVersionBump(paths: readonly string[], fileAt: FileAt, from: string, to: string): string[] {
  if (!paths.includes(VERSION_SOURCE)) return [...paths];
  const [before, after] = [fileAt(from, VERSION_SOURCE), fileAt(to, VERSION_SOURCE)];
  const moved = BUMPS.flatMap((lines) => {
    const [old, next] = [versionOf(lines, before), versionOf(lines, after)];
    return old !== null && next !== null && old !== next ? [{ lines, old, next }] : [];
  });
  if (!moved.length) return [...paths];
  const files = new Set(moved.flatMap((m) => Object.keys(m.lines)));
  const only = paths
    .filter((p) => files.has(p))
    .every((p) => {
      const was = fileAt(from, p);
      const is = fileAt(to, p);
      return was !== null && is !== null && onlyVersionsMoved(p, was, is, moved);
    });
  return only ? paths.filter((p) => !files.has(p)) : [...paths];
}
