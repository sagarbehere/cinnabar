import { describe, expect, it } from 'vitest';
import { changedPaths, fileAt, gitLines } from './git';
import { REPO_ROOT } from './paths';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { AGENT_VERSION, APP_VERSION } from '../../packages/core/src/app-info';
import {
  readAgentVersion,
  readAppVersion,
  VERSION_COPIES,
  VERSION_SOURCE,
  versionLineCount,
  versionsIn,
  withoutVersionBump,
  type FileAt,
} from './version-bump';

const [CONF, TOML, LOCK, PLIST, YML] = [
  'apps/app/src-tauri/tauri.conf.json',
  'apps/app/src-tauri/Cargo.toml',
  'apps/app/src-tauri/Cargo.lock',
  'apps/app/src-tauri/gen/apple/cinnabar_iOS/Info.plist',
  'apps/app/src-tauri/gen/apple/project.yml',
];
/** Each version file as the repository writes it, at version `v` (a second crate's or constant's value `other`). */
const files = (v: string, other = '0.9.0'): Record<string, string> => ({
  [VERSION_SOURCE]: `// the app\nexport const APP_VERSION = '${v}';\nexport const MIN = '${other}';\n`,
  [CONF]: `{\n  "productName": "Cinnabar",\n  "version": "${v}",\n  "identifier": "x"\n}\n`,
  [TOML]: `[package]\nname = "cinnabar"\nversion = "${v}"\n\n[dependencies]\nx = "${other}"\n`,
  [LOCK]: `[[package]]\nname = "cinnabar"\nversion = "${v}"\n\n[[package]]\nname = "other"\nversion = "${other}"\n`,
  [PLIST]: `\t<key>CFBundleShortVersionString</key>\n\t<string>${v}</string>\n\t<key>CFBundleVersion</key>\n\t<string>${v}</string>\n\t<key>X</key>\n\t<string>${other}</string>\n`,
  [YML]: `      info:\n        CFBundleShortVersionString: ${v}\n        CFBundleVersion: "${v}"\n        Other: ${other}\n`,
  'docs/CHANGELOG.md': `## [${v}]\n`,
});
const ALL = [VERSION_SOURCE, ...VERSION_COPIES, 'docs/CHANGELOG.md'];

/** Two commits' files: `a` before, `b` after. */
const commits =
  (a: Record<string, string>, b: Record<string, string>): FileAt =>
  (rev, path) =>
    (rev === 'a' ? a : b)[path] ?? null;
const judge = (a: Record<string, string>, b: Record<string, string>, paths = ALL) =>
  withoutVersionBump(paths, commits(a, b), 'a', 'b');

describe('a release’s version bump, set aside by the full run and the deploys (the owner, 2026-12-01)', () => {
  it('lets through a bump of every file’s own version line, in each file’s form, with docs beside it', () => {
    expect(judge(files('0.9.0'), files('0.10.0'))).toEqual(['docs/CHANGELOG.md']);
  });

  it('refuses a line at the same version that isn’t the file’s own moving with it (a constant, a dependency, a crate, a key)', () => {
    const was = files('0.9.0');
    for (const path of [VERSION_SOURCE, TOML, LOCK, PLIST, YML]) {
      const is = { ...files('0.10.0'), [path]: files('0.10.0', '0.10.0')[path]! };
      expect(judge(was, is), path).toEqual(ALL);
    }
  });

  it('refuses a version inside a longer one, and any other change to a version file, even a character', () => {
    const a = { ...files('0.9.0'), [CONF]: files('0.9.0')[CONF]!.replace('"x"', '"10.9.0"') };
    const b = { ...files('0.10.0'), [CONF]: files('0.10.0')[CONF]!.replace('"x"', '"10.10.0"') };
    expect(judge(a, b)).toEqual(ALL);
    const more = { ...files('0.10.0'), [YML]: `${files('0.10.0')[YML]!}  x: 1\n` };
    expect(judge(files('0.9.0'), more)).toEqual(ALL);
    const edited = { ...files('0.10.0'), [CONF]: files('0.10.0')[CONF]!.replace('Cinnabar', 'Cinnabar!') };
    expect(judge(files('0.9.0'), edited)).toEqual(ALL);
  });

  it('refuses a version that didn’t move or doesn’t read, and a version file that appears or goes', () => {
    expect(judge(files('0.9.0'), { ...files('0.9.0'), [CONF]: files('0.10.0')[CONF]! })).toEqual(ALL);
    const unread = { ...files('0.10.0'), [VERSION_SOURCE]: "export const APP_VERSION: string = '0.10.0';\n" };
    expect(judge(files('0.9.0'), unread)).toEqual(ALL);
    const gone = { ...files('0.10.0') };
    delete gone[PLIST];
    expect(judge(files('0.9.0'), gone)).toEqual(ALL);
  });

  it('leaves a range without the version’s source as it is; code beside a bump still counts', () => {
    expect(judge(files('0.9.0'), files('0.10.0'), ['packages/core/src/x.ts'])).toEqual(['packages/core/src/x.ts']);
    expect(judge(files('0.9.0'), files('0.10.0'), [...ALL, 'packages/core/src/x.ts'])).toEqual([
      'docs/CHANGELOG.md',
      'packages/core/src/x.ts',
    ]);
  });

  it('ADR 253: reads both versions from the real app-info.ts, in the form the catalogue knows', () => {
    const text = readFileSync(join(REPO_ROOT, VERSION_SOURCE), 'utf8');
    expect([readAppVersion(text), readAgentVersion(text)]).toEqual([APP_VERSION, AGENT_VERSION]);
  });

  it('ADR 253: sets aside a bump of the agent’s version alone, or of both at once; any other change beside it still counts', () => {
    const source = (app: string, agent: string, more = '') =>
      `export const APP_VERSION = '${app}';\n\nexport const AGENT_VERSION = '${agent}';\n${more}`;
    const at = (app: string, agent: string, more = '') => ({
      ...files(app),
      [VERSION_SOURCE]: source(app, agent, more),
    });
    expect(judge(at('1.0.0', '0.1.0'), at('1.0.0', '0.2.0'), [VERSION_SOURCE, 'apps/agent/CHANGELOG.md'])).toEqual([
      'apps/agent/CHANGELOG.md',
    ]);
    expect(judge(at('1.0.0', '0.1.0'), at('1.1.0', '0.2.0'))).toEqual(['docs/CHANGELOG.md']);
    expect(judge(at('1.0.0', '0.1.0'), at('1.0.0', '0.2.0', 'export const X = 1;\n'), [VERSION_SOURCE])).toEqual([
      VERSION_SOURCE,
    ]); // code beside it
    expect(judge(at('1.0.0', '0.1.0'), at('1.0.0', '0.1.0'), [VERSION_SOURCE])).toEqual([VERSION_SOURCE]); // nothing moved
  });

  it('sets aside the real 0.10.0 bump (the release tag’s commit), every file in its real form', () => {
    const paths = changedPaths('v0.10.0~1', 'v0.10.0', REPO_ROOT).map((c) => c.path);
    const real: FileAt = (rev, path) => fileAt(rev === 'a' ? 'v0.10.0~1' : 'v0.10.0', path, REPO_ROOT);
    expect(withoutVersionBump(paths, real, 'a', 'b')).toEqual(['docs/CHANGELOG.md']);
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

  it('a version file’s version lines as written, and how many it holds: a key in another form reads short of its count', () => {
    const yml = '        CFBundleShortVersionString: 0.10.0\n        CFBundleVersion: "0.10.0"\n';
    expect([versionsIn(YML, yml), versionLineCount(YML)]).toEqual([['0.10.0', '0.10.0'], 2]);
    expect(versionsIn(YML, yml.replace('"0.10.0"', '0.10.0'))).toEqual(['0.10.0']); // CFBundleVersion unquoted: missed
    expect([versionsIn('README.md', yml), versionLineCount('README.md')]).toEqual([[], 0]);
  });
});
