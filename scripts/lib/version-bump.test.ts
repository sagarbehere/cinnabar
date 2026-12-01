import { describe, expect, it } from 'vitest';
import { gitLines, fileAt } from './git';
import { REPO_ROOT } from './paths';
import { readAppVersion, VERSION_COPIES, VERSION_SOURCE, withoutVersionBump, type FileAt } from './version-bump';

const appInfo = (v: string) => `// the app\nexport const APP_VERSION = '${v}';\nexport const BUNDLE_ID = 'x';\n`;
const lock = (v: string, other = '0.9.0') =>
  `[[package]]\nname = "cinnabar"\nversion = "${v}"\n\n[[package]]\nname = "other"\nversion = "${other}"\n`;
const plist = (v: string) => `<key>CFBundleShortVersionString</key>\n<string>${v}</string>\n`;

/** Two commits' files: `a` before, `b` after. */
function commits(a: Record<string, string>, b: Record<string, string>): FileAt {
  return (rev, path) => (rev === 'a' ? a : b)[path] ?? null;
}
const before = { [VERSION_SOURCE]: appInfo('0.9.0'), [VERSION_COPIES[4]!]: plist('0.9.0'), 'docs/CHANGELOG.md': 'old' };
const bumped = {
  [VERSION_SOURCE]: appInfo('0.10.0'),
  [VERSION_COPIES[4]!]: plist('0.10.0'),
  'docs/CHANGELOG.md': 'new',
};
const paths = [VERSION_SOURCE, VERSION_COPIES[4]!, 'docs/CHANGELOG.md'];

describe('a release’s version bump, set aside by the full run and the deploys (the owner, 2026-12-01)', () => {
  it('lets through a bump that only replaces the old version by the new in its files, with docs beside it', () => {
    expect(withoutVersionBump(paths, commits(before, bumped), 'a', 'b')).toEqual(['docs/CHANGELOG.md']);
  });

  it('keeps every path when a version file changes anything more, even a character', () => {
    const more = { ...bumped, [VERSION_COPIES[4]!]: `${plist('0.10.0')}<key>X</key>\n` };
    expect(withoutVersionBump(paths, commits(before, more), 'a', 'b')).toEqual(paths);
    const source = { ...bumped, [VERSION_SOURCE]: `${appInfo('0.10.0')}export const MORE = 1;\n` };
    expect(withoutVersionBump(paths, commits(before, source), 'a', 'b')).toEqual(paths);
  });

  it('keeps every path when the version didn’t move, doesn’t read, or a version file appears or goes', () => {
    const same = { ...bumped, [VERSION_SOURCE]: `${appInfo('0.9.0')}// a note\n` };
    expect(withoutVersionBump(paths, commits(before, same), 'a', 'b')).toEqual(paths);
    const unread = { ...bumped, [VERSION_SOURCE]: appInfo('0.10.0').replace('APP_VERSION =', 'APP_VERSION: string =') };
    expect(withoutVersionBump(paths, commits(before, unread), 'a', 'b')).toEqual(paths);
    const gone: Record<string, string> = { ...bumped };
    delete gone[VERSION_COPIES[4]!];
    expect(withoutVersionBump(paths, commits(before, gone), 'a', 'b')).toEqual(paths);
  });

  it('in Cargo.lock, moves only the app’s own version line: another crate at the same version keeps its line', () => {
    const l = VERSION_COPIES[2]!;
    const a = { ...before, [l]: lock('0.9.0') };
    const b = { ...bumped, [l]: lock('0.10.0') }; // "other" stays at 0.9.0, as a real lock holds such crates
    expect(withoutVersionBump([...paths, l], commits(a, b), 'a', 'b')).toEqual(['docs/CHANGELOG.md']);
    const both = { ...bumped, [l]: lock('0.10.0', '0.10.0') }; // another crate's line moved too
    expect(withoutVersionBump([...paths, l], commits(a, both), 'a', 'b')).toEqual([...paths, l]);
  });

  it('keeps every path when a version file gains or loses a line', () => {
    const longer = { ...bumped, [VERSION_COPIES[4]!]: `${plist('0.10.0')}\n` };
    expect(withoutVersionBump(paths, commits(before, longer), 'a', 'b')).toEqual(paths);
  });

  it('leaves a range without the version’s source as it is, and code beside a bump still counts', () => {
    expect(withoutVersionBump(['packages/core/src/x.ts'], commits(before, bumped), 'a', 'b')).toEqual([
      'packages/core/src/x.ts',
    ]);
    expect(withoutVersionBump([...paths, 'packages/core/src/x.ts'], commits(before, bumped), 'a', 'b')).toEqual([
      'docs/CHANGELOG.md',
      'packages/core/src/x.ts',
    ]);
  });

  it('names every file of the repository that writes the app’s version, outside tests and docs', () => {
    const version = readAppVersion(fileAt('HEAD', VERSION_SOURCE, REPO_ROOT) ?? '');
    expect(version).not.toBeNull();
    // as a copy writes it: quoted, in a tag, or a YAML value ending its line; a comment's example (prose) is no copy
    const written = `(['"]|>|: )${version!.replaceAll('.', '[.]')}(['"<]|$)`;
    const writers = gitLines(['grep', '-l', '-E', '-e', written, 'HEAD', '--', 'apps', 'packages'], { cwd: REPO_ROOT })
      .map((l) => l.replace(/^HEAD:/, ''))
      .filter((p) => !/\.test\.ts$|\/testing\.ts$|\.spec\.ts$/.test(p));
    expect(writers.sort()).toEqual([VERSION_SOURCE, ...VERSION_COPIES].sort());
  });
});
