import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { changedPaths, fileAt, git } from './git';
import { REPO_ROOT } from './paths';
import { VERSION_SOURCE, type FileAt } from './version-bump';
import { tempDir } from './temp-dir';
import { NEWER_VERSIONS } from '../../packages/core/src/testing';
import { deployProblem } from './deploy-web';
import {
  AGENT_RELEASE,
  macOnlyNotes,
  iosOnlyModules,
  macOnlyProblem,
  macOnlyRelease,
  BUILT_FROM_NAME,
  builtCommit,
  APP_RELEASE,
  latestIsAppProblem,
  DMG_DIR,
  latestTagArgs,
  latestTagOf,
  macBuildArgs,
  publishProblem,
  publishRelease,
  publishStep,
  releaseCreateArgs,
  releaseEnv,
  releaseKeys,
  releaseNotes,
  releasePublishArgs,
  releaseStateArgs,
  releaseUploadArgs,
  theDmg,
  RELEASE_NOTES_LIMIT,
  versionChanges,
  versionProblem,
} from './release';
import { gatekeeperArgs, notarizeArgs, verifyArgs } from './mac-signing';

describe('ADR 219 decision 9: npm run release:mac', () => {
  const env = {
    APPLE_SIGNING_IDENTITY: 'Developer ID Application: A Person (TEAM123)',
    APP_STORE_CONNECT_KEY_ID: 'KEY456',
    APP_STORE_CONNECT_ISSUER_ID: 'issuer-789',
  };
  const keys = {
    identity: 'Developer ID Application: A Person (TEAM123)',
    keyId: 'KEY456',
    issuer: 'issuer-789',
    keyPath: '/home/a/.appstoreconnect/private_keys/AuthKey_KEY456.p8',
  };

  it('takes a Developer ID identity and the API key from the environment, and names each that is missing', () => {
    expect(releaseKeys(env, '/home/a')).toEqual({ problem: `The API key's file isn't at ${keys.keyPath}.` }); // every release tool asks for its file
    using home = tempDir('release-keys');
    const keyPath = join(home.path, '.appstoreconnect/private_keys/AuthKey_KEY456.p8');
    mkdirSync(dirname(keyPath), { recursive: true });
    writeFileSync(keyPath, 'key');
    expect(releaseKeys(env, home.path)).toEqual({ ...keys, keyPath });
    expect(releaseKeys({}, '/home/a')).toEqual({
      problem: expect.stringContaining(
        'APPLE_SIGNING_IDENTITY (your "Developer ID Application: …" identity), APP_STORE_CONNECT_KEY_ID, APP_STORE_CONNECT_ISSUER_ID',
      ),
    });
    expect(releaseKeys({ ...env, APP_STORE_CONNECT_ISSUER_ID: ' ' }, '/home/a')).toEqual({
      problem: expect.stringMatching(/^Set APP_STORE_CONNECT_ISSUER_ID first/),
    });
  });

  it('refuses a development or distribution identity: only a Developer ID’s app opens on any Mac', () => {
    for (const identity of ['Apple Development: a@example.org (TEAM123)', 'Apple Distribution: A Person (TEAM123)'])
      expect(releaseKeys({ ...env, APPLE_SIGNING_IDENTITY: identity }, '/home/a')).toEqual({
        problem: expect.stringContaining('a release is signed with a "Developer ID Application: …" identity'),
      });
  });

  it('refuses what the other deploys refuse: another branch, uncommitted changes, an unpushed HEAD', () => {
    const ok = { branch: 'main', status: '', headPushed: true };
    expect(deployProblem(ok, 'the Mac app')).toBeNull();
    expect(deployProblem({ ...ok, branch: 'work' }, 'the Mac app')).toContain('the Mac app is deployed from main only');
    expect(deployProblem({ ...ok, headPushed: false }, 'the Mac app')).toContain('HEAD isn’t pushed');
  });

  it('decision 5: a version is released once and never lower; the first release has nothing before it', () => {
    expect([
      versionProblem('0.9.0', null, APP_RELEASE),
      versionProblem('0.9.1', 'v0.9.0', APP_RELEASE),
      versionProblem('0.10.0', 'v0.9.9', APP_RELEASE),
      versionProblem('1.0.0', 'v0.99.0', APP_RELEASE),
    ]).toEqual([null, null, null, null]);
    expect(versionProblem('0.9.0', 'v0.9.0', APP_RELEASE)).toContain(
      "0.9.0 isn't newer than the latest release, v0.9.0",
    );
    expect(versionProblem('0.8.9', 'v0.9.0', APP_RELEASE)).toContain("isn't newer");
    expect(versionProblem('0.9', null, APP_RELEASE)).toContain('not three numbers');
    expect(versionProblem('0.9.1', 'nightly', APP_RELEASE)).toContain('release by hand');
  });

  it('[UI-81] releases only what the app’s own check reads as newer, so every release shows its banner', () => {
    expect(NEWER_VERSIONS.map(([latest, mine]) => versionProblem(latest, `v${mine}`, APP_RELEASE) === null)).toEqual(
      NEWER_VERSIONS.map(([, , newer]) => newer),
    );
  });

  it('builds for Apple Silicon, the app and its disk image, with the update check; Tauri signs and notarizes from the environment', () => {
    expect(macBuildArgs({ identifier: 'org.example.todo' })).toEqual([
      'tauri',
      'build',
      '--target',
      'aarch64-apple-darwin',
      '--bundles',
      'app,dmg',
      '--features',
      'update-check',
      '--config',
      '{"identifier":"org.example.todo"}',
    ]);
    // Tauri's Apple ID notarization would win over the key: the caller's variables for it are left out.
    expect(
      releaseEnv({ HOME: '/home/a', APPLE_ID: 'a@example.org', APPLE_PASSWORD: 'p', APPLE_TEAM_ID: 'T' }, keys),
    ).toEqual({
      HOME: '/home/a',
      APPLE_SIGNING_IDENTITY: keys.identity,
      APPLE_API_KEY: 'KEY456',
      APPLE_API_ISSUER: 'issuer-789',
      APPLE_API_KEY_PATH: keys.keyPath,
    });
  });

  it('finds the one disk image the build left, or says what it found', () => {
    expect(theDmg(['Cinnabar_0.9.0_aarch64.dmg', 'bundle_dmg.sh'])).toEqual({
      dmg: `${DMG_DIR}/Cinnabar_0.9.0_aarch64.dmg`,
    });
    expect(theDmg([])).toEqual({ problem: expect.stringContaining('found none') });
    expect(theDmg(['a.dmg', 'b.dmg'])).toEqual({ problem: expect.stringContaining('found a.dmg, b.dmg') });
  });

  it('checks the disk image Tauri signed, notarizes it, and checks it as Gatekeeper will', () => {
    expect(verifyArgs('/r/Cinnabar.dmg')).toEqual(['--verify', '--strict', '--verbose=2', '/r/Cinnabar.dmg']);
    expect(notarizeArgs('/r/Cinnabar.dmg', keys)).toEqual([
      'notarytool',
      'submit',
      '/r/Cinnabar.dmg',
      '--key',
      keys.keyPath,
      '--key-id',
      'KEY456',
      '--issuer',
      'issuer-789',
      '--wait',
    ]);
    expect(gatekeeperArgs('/r/Cinnabar.dmg')).toEqual([
      '--assess',
      '--type',
      'open',
      '--context',
      'context:primary-signature',
      '--verbose',
      '/r/Cinnabar.dmg',
    ]);
  });

  it('decision 9: the release is made a draft with its files, then published as the latest', () => {
    expect(
      releaseCreateArgs({
        kind: APP_RELEASE,
        version: '0.9.0',
        files: ['/r/Cinnabar.dmg', '/r/latest.json'],
        notes: 'n',
        commit: 'abc123',
      }),
    ).toEqual([
      'release',
      'create',
      'v0.9.0',
      '/r/Cinnabar.dmg',
      '/r/latest.json',
      '--target',
      'abc123',
      '--draft',
      '--latest=false',
      '--title',
      'Cinnabar 0.9.0',
      '--notes',
      'n',
    ]);
    expect(releasePublishArgs(APP_RELEASE, '0.9.0')).toEqual([
      'release',
      'edit',
      'v0.9.0',
      '--draft=false',
      '--latest=true',
    ]);
    // ADR 253 decision 2: the agent's never becomes GitHub's latest, which the app's download and update check follow
    expect(releasePublishArgs(AGENT_RELEASE, '0.1.0')).toEqual([
      'release',
      'edit',
      'agent-v0.1.0',
      '--draft=false',
      '--latest=false',
    ]);
    expect(releaseCreateArgs({ kind: AGENT_RELEASE, version: '0.1.0', files: [], notes: 'n', commit: 'c' })).toEqual(
      expect.arrayContaining(['agent-v0.1.0', '--latest=false', 'Cinnabar agent 0.1.0']),
    );
    expect([latestIsAppProblem('v0.11.0\n'), latestIsAppProblem('agent-v0.1.0')]).toEqual([
      null,
      expect.stringContaining('not the app'),
    ]);
  });

  it('the first release finds no latest one; a later release its tag', () => {
    expect(latestTagArgs()).toEqual(['release', 'list', '--exclude-drafts', '--limit', '100', '--json', 'tagName']);
    const list = (...tags: string[]) => JSON.stringify(tags.map((tagName) => ({ tagName })));
    expect([
      latestTagOf('', APP_RELEASE),
      latestTagOf('[]', APP_RELEASE),
      latestTagOf(list('v0.9.0'), APP_RELEASE),
    ]).toEqual([null, null, 'v0.9.0']);
    // ADR 253: each kind finds its own newest among the other's
    const mixed = list('agent-v0.2.0', 'v0.11.0', 'agent-v0.1.0', 'v0.10.1');
    expect([latestTagOf(mixed, APP_RELEASE), latestTagOf(mixed, AGENT_RELEASE)]).toEqual(['v0.11.0', 'agent-v0.2.0']);
    expect(latestTagOf(list('v0.11.0'), AGENT_RELEASE)).toBeNull(); // the first agent release
    expect(versionProblem('0.12.0', latestTagOf(mixed, APP_RELEASE), APP_RELEASE)).toBeNull();
    expect(versionProblem('0.1.0', 'agent-v0.1.0', AGENT_RELEASE)).toContain('raise AGENT_VERSION');
  });

  it('a publish that stopped part way runs again: a draft is finished, its files replaced; a published release is refused', () => {
    expect([publishStep(null, APP_RELEASE), publishStep('true\n', APP_RELEASE)]).toEqual(['create', 'finish']);
    expect(publishStep('false\n', APP_RELEASE)).toEqual({ problem: expect.stringContaining('published already') });
    expect(releaseStateArgs(APP_RELEASE, '0.9.0')).toEqual([
      'release',
      'view',
      'v0.9.0',
      '--json',
      'isDraft',
      '--jq',
      '.isDraft',
    ]);
    expect(releaseUploadArgs(APP_RELEASE, '0.9.0', ['/r/Cinnabar.dmg'])).toEqual([
      'release',
      'upload',
      'v0.9.0',
      '/r/Cinnabar.dmg',
      '--clobber',
    ]);
  });
});

/** Where the app's release is built, and by what. */
const BUILT = { dir: '/r', command: 'npm run release:mac' };

describe('ADR 219 decision 10: publishing what was checked', () => {
  it('publishes the files built from HEAD, or from a commit behind it with only docs since (the data check’s record)', () => {
    expect(
      publishProblem({ builtFrom: 'abc1234def', isAncestor: true, pathsSince: [], built: BUILT, laterCode: 'refused' }),
    ).toBeNull();
    expect(
      publishProblem({
        builtFrom: 'abc1234def',
        isAncestor: true,
        pathsSince: ['docs/runbooks.md', 'apps/agent/CHANGELOG.md'], // documentation, the agent's changelog too (pathKind)
        built: BUILT,
        laterCode: 'refused',
      }),
    ).toBeNull();
    expect(
      publishProblem({ builtFrom: null, isAncestor: false, pathsSince: [], built: BUILT, laterCode: 'refused' }),
    ).toContain('Nothing is built');
    expect(
      publishProblem({
        builtFrom: 'abc1234def',
        isAncestor: false,
        pathsSince: [],
        built: BUILT,
        laterCode: 'refused',
      }),
    ).toContain("abc1234, which isn't behind HEAD");
    expect(
      publishProblem({
        builtFrom: 'abc1234def',
        isAncestor: true,
        pathsSince: ['docs/runbooks.md', 'apps/app/src/main.ts'],
        built: BUILT,
        laterCode: 'refused',
      }),
    ).toContain('Code changed since the build (apps/app/src/main.ts)');
  });

  it('ADR 254 decision 1: the Mac’s release, waiting for the App Store, publishes its built files though code came after', () => {
    expect(APP_RELEASE.laterCode).toBe('allowed');
    expect(AGENT_RELEASE.laterCode).toBe('refused');
    const later = { builtFrom: 'abc1234def', isAncestor: true, pathsSince: ['apps/app/src/main.ts'], built: BUILT };
    expect(publishProblem({ ...later, laterCode: APP_RELEASE.laterCode })).toBeNull();
    expect(publishProblem({ ...later, laterCode: AGENT_RELEASE.laterCode })).toContain('Code changed since the build');
    expect(publishProblem({ ...later, isAncestor: false, laterCode: 'allowed' })).toContain('build again');
    expect(publishProblem({ ...later, builtFrom: null, laterCode: 'allowed' })).toContain('Nothing is built');
  });

  it('the commit a release’s files were built from, read beside them and checked against HEAD', () => {
    const dir = tempDir('built-commit');
    const head = git(['rev-parse', 'HEAD']);
    const o = { dir: dir.path, command: 'npm run release:mac', kind: APP_RELEASE, head };
    try {
      expect(() => builtCommit(o)).toThrow(`Nothing is built in ${dir.path}: run \`npm run release:mac\` first.`);
      writeFileSync(join(dir.path, BUILT_FROM_NAME), `${head}\n`);
      expect(builtCommit(o)).toBe(head);
      writeFileSync(join(dir.path, BUILT_FROM_NAME), '0000000000000000000000000000000000000000\n');
      expect(() => builtCommit(o)).toThrow("isn't behind HEAD");
    } finally {
      dir[Symbol.dispose]();
    }
  });

  it('the notes are the version’s changelog section, then how to install', () => {
    expect(releaseNotes('### Fixed\n- A fix.')).toBe(
      '### Fixed\n- A fix.\n\n## Install\n\nOpen Cinnabar.dmg and drag Cinnabar into Applications. Apple Silicon Macs, macOS 13 or later.',
    );
  });

  describe('a version’s changes, from the changelog', () => {
    const changelog = [
      '# Changelog',
      '',
      '## [Unreleased]',
      '',
      '## [0.10.10] - 2026-12-09',
      '',
      '- Ten.',
      '',
      '## [0.10.1] - 2026-12-03',
      '',
      '### Changed',
      '- One.',
      '',
      '### Fixed',
      '- Two.',
      '',
      '## [0.10.0] - 2026-12-01',
      '',
      '- Last.',
      '',
    ].join('\n');

    it('takes its section whole, its subheadings included, up to the next version', () => {
      expect(versionChanges(changelog, '0.10.1')).toEqual({ section: '### Changed\n- One.\n\n### Fixed\n- Two.' });
    });

    it('takes the last section up to the file’s end, and never a version that only starts the same', () => {
      expect(versionChanges(changelog, '0.10.0')).toEqual({ section: '- Last.' });
      expect(versionChanges(changelog, '0.10.10')).toEqual({ section: '- Ten.' });
    });

    it('refuses a version with no section, or an empty one', () => {
      expect(versionChanges(changelog, '0.11.0')).toEqual({
        problem:
          "docs/CHANGELOG.md has no changes for 0.11.0 (a `## [0.11.0] - <date>` section): the release's notes are that section.",
      });
      expect(versionChanges(changelog.replace('- Ten.', ''), '0.10.10')).toHaveProperty('problem');
    });

    it('takes a section whose notes are as long as GitHub takes, and refuses one character more', () => {
      const room = RELEASE_NOTES_LIMIT - releaseNotes('- ').length;
      const at = changelog.replace('- Ten.', `- ${'x'.repeat(room)}`);
      expect(releaseNotes(`- ${'x'.repeat(room)}`)).toHaveLength(RELEASE_NOTES_LIMIT);
      expect(versionChanges(at, '0.10.10')).toEqual({ section: `- ${'x'.repeat(room)}` });
      expect(versionChanges(at.replace('- x', '- xx'), '0.10.10')).toEqual({
        problem: `docs/CHANGELOG.md's section for 0.10.10 makes notes of ${RELEASE_NOTES_LIMIT + 1} characters, more than GitHub's ${RELEASE_NOTES_LIMIT}: shorten it.`,
      });
    });
  });
});

describe('ADR 254 decision 4: a Mac-only fix, ahead of the mark', () => {
  // the real 0.10.0 bump (v0.10.0~1 → v0.10.0): app-info.ts, its copies (Cargo, tauri.conf.json, the iOS project), the changelog
  const bump = changedPaths('v0.10.0~1', 'v0.10.0', REPO_ROOT).map((c) => c.path);
  const read = new Map<string, string | null>(); // each file read from git once: the suite runs these beside much else
  const atTag = (rev: string, path: string) => {
    const key = `${rev}:${path}`;
    if (!read.has(key)) read.set(key, fileAt(rev === 'tag' ? 'v0.10.0~1' : 'v0.10.0', path, REPO_ROOT));
    return read.get(key)!;
  };
  const real =
    (extra: Record<string, string> = {}): FileAt =>
    (rev, path) =>
      rev === 'built' && path in extra ? extra[path]! : atTag(rev, path);
  const problem = (paths: string[], o: { fileAt?: FileAt; why?: string } = {}) =>
    macOnlyProblem({
      tag: 'tag',
      built: 'built',
      paths,
      fileAt: o.fileAt ?? real(),
      why: o.why ?? 'the menu bar icon',
    });
  const LIB = 'apps/app/src-tauri/src/lib.rs';

  it('goes when every change is the Mac’s: its shell, its release files, a test, docs, beside a version bump', () => {
    expect(problem([...bump, LIB])).toBeNull();
    expect(problem([LIB, 'scripts/lib/release.ts', 'scripts/lib/release.test.ts', 'docs/runbooks.md'])).toBeNull();
  });

  it('judges each version file on its own: a Mac fix that changes Cargo.lock beside its bump goes', () => {
    const lock = atTag('built', 'apps/app/src-tauri/Cargo.lock')!;
    const fileAtWithCrate = real({ 'apps/app/src-tauri/Cargo.lock': `${lock}\n[[package]]\nname = "a-new-crate"\n` });
    expect(problem([...bump, LIB], { fileAt: fileAtWithCrate })).toBeNull();
  });

  it('is refused for anything the other apps share, the iOS app’s files among them, naming it', () => {
    expect(problem([...bump, LIB, 'apps/app/src/main.ts'])).toContain(
      'since tag, apps/app/src/main.ts changed, which the other apps share',
    );
    expect(problem([LIB, 'packages/core/src/settings.ts'])).toContain('packages/core/src/settings.ts');
    for (const ios of [
      'apps/app/src-tauri/gen/apple/Sources/cinnabar/main.mm',
      'apps/app/src-tauri/src/keychain_ios.rs',
      'apps/app/src-tauri/src/background.rs',
      'apps/app/src-tauri/tauri.ios.conf.json',
      'apps/app/src-tauri/Info.ios.plist',
    ])
      expect(problem([LIB, ios]), ios).toContain(ios);
  });

  it('a version file changed beyond its version line is no bump: refused when it is the other apps’', () => {
    const info = atTag('built', VERSION_SOURCE)!;
    const shared = real({ [VERSION_SOURCE]: `${info}export const ANOTHER = 1;\n` });
    expect(problem([...bump, LIB], { fileAt: shared })).toContain(VERSION_SOURCE);
    const plist = 'apps/app/src-tauri/gen/apple/cinnabar_iOS/Info.plist';
    const ios = real({ [plist]: `${atTag('built', plist)!}<!-- an iOS change -->\n` });
    expect(problem([...bump, LIB], { fileAt: ios })).toContain(plist);
  });

  it('the iOS-only modules are read from the shell’s lib.rs, as each system builds them', () => {
    const lib =
      '#[cfg(target_os = "ios")]\nmod background;\n#[cfg(apple)]\nmod shell_files;\n#[cfg(target_os = "ios")]\npub mod push;\n';
    expect(iosOnlyModules(lib)).toEqual(['apps/app/src-tauri/src/background.rs', 'apps/app/src-tauri/src/push.rs']);
    const real = readFileSync(join(REPO_ROOT, 'apps/app/src-tauri/src/lib.rs'), 'utf8');
    expect(iosOnlyModules(real)).toContain('apps/app/src-tauri/src/background.rs');
    // every module under a cfg naming iOS, in whatever form, is one the reader finds: a form it can't read fails here
    const lines = real.split('\n').map((l) => l.trim());
    const underIos = lines.filter((l, i) => /^#\[cfg\(.*ios/.test(l) && /^(pub )?mod \w+/.test(lines[i + 1] ?? ''));
    expect(iosOnlyModules(real)).toHaveLength(underIos.length);
  });

  it('is refused with nothing of the Mac’s own code: a bump alone, its release files alone, docs and tests', () => {
    expect(problem(bump)).toContain('no Mac-only fix to release');
    expect(problem([...bump, 'scripts/lib/release.ts'])).toContain('no Mac-only fix to release');
    expect(problem(['docs/runbooks.md', 'scripts/lib/release.test.ts'])).toContain('no Mac-only fix to release');
    expect(problem([LIB], { why: '  ' })).toContain('--mac-only takes why');
  });

  it('needs a marked version, its tag in this clone', () => {
    const o = { built: 'built', why: 'x', inClone: () => true, changed: () => [LIB], fileAt: real() };
    expect(macOnlyRelease({ ...o, mark: null })).toContain('No native app version is marked yet');
    expect(macOnlyRelease({ ...o, mark: { version: '0.12.0' }, inClone: () => false })).toContain(
      "v0.12.0 isn't in this clone: git fetch --tags",
    );
    expect(macOnlyRelease({ ...o, mark: { version: '0.12.0' } })).toBeNull();
  });

  it('its notes say why it went ahead', () => {
    expect(macOnlyNotes('### Fixed\n- x', ' the icon ')).toBe(
      '### Fixed\n- x\n\nA fix for the Mac alone, ahead of the other apps: the icon',
    );
  });
});

describe('decision 9, ADR 253 decision 2: the Mac app’s release published through the one publishing', () => {
  it('its disk image and latest file go up as a draft at the commit built, then published as GitHub’s latest, which the check finds the app’s', () => {
    const calls: string[][] = [];
    const gh = {
      read: (args: readonly string[]) => (calls.push([...args]), 'v0.12.0\n'),
      run: (args: readonly string[]) => void calls.push([...args]),
      state: (args: readonly string[]) => (calls.push([...args]), null),
    };
    const files = ['/r/Cinnabar.dmg', '/r/latest.json'];
    let notesRead = 0;
    const notes = () => (notesRead++, '### Fixed\n- x');
    publishRelease({ kind: APP_RELEASE, version: '0.12.0', files, notes, commit: 'abc1234' }, gh);
    expect(calls.map((c) => c.slice(0, 3).join(' '))).toEqual([
      'release view v0.12.0',
      'release create v0.12.0',
      'release edit v0.12.0',
      'release view --json',
    ]);
    expect(calls[1]!.slice(3, 6)).toEqual([...files, '--target']);
    expect(calls[2]).toEqual(['release', 'edit', 'v0.12.0', '--draft=false', '--latest=true']);
    expect(notesRead).toBe(1);
  });

  it('a stopped run’s draft gets its files again, its notes not read; a published one is refused', () => {
    const calls: string[][] = [];
    const gh = (state: string) => ({
      read: () => 'v0.12.0',
      run: (args: readonly string[]) => void calls.push([...args]),
      state: () => state,
    });
    const o = { kind: APP_RELEASE, version: '0.12.0', files: ['/r/Cinnabar.dmg'], commit: 'abc' };
    publishRelease({ ...o, notes: () => expect.unreachable('notes read for a draft') }, gh('true\n'));
    expect(calls[0]).toEqual(['release', 'upload', 'v0.12.0', '/r/Cinnabar.dmg', '--clobber']);
    expect(() => publishRelease({ ...o, notes: () => 'n' }, gh('false\n'))).toThrow('published already');
  });
});
