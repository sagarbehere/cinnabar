import { APP_DISPLAY_NAME, APP_VERSION, BUNDLE_ID } from '../../packages/core/src/app-info';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { REPO_ROOT } from '../../scripts/lib/paths';
import { VERSION_COPIES, versionLineCount, versionsIn } from '../../scripts/lib/version-bump';
import {
  APP_CSP,
  iosReleaseConfig,
  macReleaseConfig,
  tauriConfig,
  tauriIosConfig,
  tauriMacosConfig,
} from '../../scripts/lib/tauri-config';

vi.mock('../../apps/app/src/platform', () => ({ isTauri: false })); // host.ts's import; this file asks no shell
const { hostOf } = await import('../../apps/app/src/host');

const tauri = (path: string) => readFileSync(join(REPO_ROOT, 'apps/app/src-tauri', path), 'utf8');
/** The native OSes: Cargo.toml's target table for the notifications plugin (`cfg(apple)`). */
const nativeOses = () =>
  [
    ...(/\[target\.'cfg\(any\(([^)]*)\)\)'\.dependencies\]/.exec(tauri('Cargo.toml'))?.[1] ?? '').matchAll(
      /target_os = "(\w+)"/g,
    ),
  ].map((m) => m[1] ?? '');

/**
 * A plist's top-level keys and their values, compared as text without whitespace; a dict's or an array's value is read
 * whole, nested ones counted (ADR 236's scene manifest; [UI-124]'s URL types, an array of dicts of arrays). A value of a
 * kind it can't read (a number, a date) is an error, not skipped.
 */
function plistKeys(text: string): Map<string, string> {
  let rest = (/<plist[^>]*>\s*<dict>([\s\S]*)<\/dict>\s*<\/plist>/.exec(text)?.[1] ?? '').replace(
    /<!--[\s\S]*?-->/g,
    '',
  );
  const entry = /^\s*<key>([^<]+)<\/key>\s*(<string>[^<]*<\/string>|<(?:true|false)\/>|<array>|<dict>)/;
  const read = new Map<string, string>();
  for (let m = entry.exec(rest); m !== null; m = entry.exec(rest)) {
    const opened = m[2] === '<dict>' ? 'dict' : m[2] === '<array>' ? 'array' : null;
    const end = opened ? closeOf(rest, m[0].length, opened) : m[0].length;
    read.set(m[1] ?? '', rest.slice(m[0].length - (m[2] ?? '').length, end).replace(/\s+/g, ''));
    rest = rest.slice(end);
  }
  if (rest.trim() !== '')
    throw new Error(`a plist value of a kind this test doesn't read: ${rest.trim().slice(0, 60)}`);
  return read;
}

/** Where the dict or array opened just before `from` closes: past its closing tag, nested ones of its kind counted. */
function closeOf(text: string, from: number, kind: 'dict' | 'array'): number {
  let depth = 1;
  for (const tag of text.slice(from).matchAll(new RegExp(`</?${kind}>`, 'g'))) {
    depth += tag[0] === `<${kind}>` ? 1 : -1;
    if (depth === 0) return from + tag.index + tag[0].length;
  }
  throw new Error(`a plist ${kind} that never closes`);
}

/** How Tauri lays a platform's file over the shared one: a JSON merge patch (RFC 7396), an array replaced whole. */
function mergePatch(base: unknown, patch: unknown): unknown {
  if (typeof patch !== 'object' || patch === null || Array.isArray(patch)) return patch;
  const out: Record<string, unknown> =
    typeof base === 'object' && base !== null && !Array.isArray(base) ? { ...(base as Record<string, unknown>) } : {};
  for (const [k, v] of Object.entries(patch)) out[k] = mergePatch(out[k], v);
  return out;
}

describe('the native apps’ configuration (ADR 093, ADR 207)', () => {
  it('[SYNC-18] [SYNC-19] the built app has a strict Content-Security-Policy; Tauri adds none in development, whose server sends its own', () => {
    const directives = new Map(APP_CSP.split('; ').map((d) => [d.split(' ')[0], d.split(' ').slice(1)]));
    expect(directives.get('default-src')).toEqual(["'self'"]);
    for (const none of ['object-src', 'base-uri', 'form-action', 'frame-ancestors'])
      expect(directives.get(none)).toEqual(["'none'"]);
    // A `*` only as the port of a relay on this machine: no host is a wildcard.
    expect(APP_CSP.replace(/ws:\/\/(localhost|127\.0\.0\.1):\*/g, '')).not.toMatch(/'unsafe-inline'|'unsafe-eval'|\*/);
    // [SYNC-19] Tauri's IPC, and the person's relay: any host over `wss:`, or this machine over `ws:` (ADR 137 decision 9).
    expect(directives.get('connect-src')).toEqual([
      "'self'",
      'ipc:',
      'http://ipc.localhost',
      'wss:',
      'ws://localhost:*',
      'ws://127.0.0.1:*',
    ]);
    expect(tauriConfig().app.security).toEqual({ csp: APP_CSP, devCsp: null }); // the committed file is this config: `npm run gen:check`
  });

  it('[UI-108] ADR 207 decision 7: the Mac gets its window, its bundles and its oldest macOS from its own file; iOS shares the rest', () => {
    const mac = mergePatch(tauriConfig(), tauriMacosConfig()) as ReturnType<typeof tauriConfig> &
      ReturnType<typeof tauriMacosConfig>;
    expect(mac.app.windows).toEqual([
      { title: APP_DISPLAY_NAME, width: 1280, height: 820, minWidth: 900, minHeight: 600, resizable: true },
    ]);
    expect(mac.bundle).toMatchObject({
      targets: ['app', 'dmg'],
      macOS: { minimumSystemVersion: '13.0' },
      category: 'Productivity',
    });
    expect(mac.app.security).toEqual({ csp: APP_CSP, devCsp: null });
    const ios = mergePatch(tauriConfig(), tauriIosConfig()) as ReturnType<typeof tauriConfig> &
      ReturnType<typeof tauriIosConfig>;
    expect(ios.app.windows).toEqual([{ title: APP_DISPLAY_NAME }]); // the screen's size, not the Mac's window
    expect(ios.bundle).not.toHaveProperty('targets');
    expect(ios.bundle.iOS.minimumSystemVersion).toBe('17.0'); // ADR 207 decision 1's amendment: the oldest of the last few years
    expect(JSON.stringify([tauriConfig(), tauriMacosConfig(), tauriIosConfig()])).not.toMatch(/developmentTeam/); // decision 6: only from the environment
  });

  it('[UI-117] ADR 235 decision 1: one version, app-info’s, on every copy’s own version line that a release moves', () => {
    expect(tauriConfig().version).toBe(APP_VERSION);
    for (const path of VERSION_COPIES) {
      const versions = versionsIn(path, readFileSync(join(REPO_ROOT, path), 'utf8'));
      expect(versions.length, path).toBe(versionLineCount(path)); // a key written in another form is missed, not skipped
      expect(new Set(versions), path).toEqual(new Set([APP_VERSION]));
    }
  });

  it('ADR 207 decision 8: the committed Xcode project holds the configs’ bundle id and oldest iOS (its version: the [UI-117] test); a change to them reruns `tauri ios init`', () => {
    const apple = (path: string) => readFileSync(join(REPO_ROOT, 'apps/app/src-tauri/gen/apple', path), 'utf8');
    const values = (text: string, key: string) =>
      [...text.matchAll(new RegExp(`\\b${key}\\s*[:=]\\s*"?([^";\\s]+)`, 'g'))].map((m) => m[1]);
    const yml = apple('project.yml');
    const pbx = apple('cinnabar.xcodeproj/project.pbxproj');
    expect(
      new Set([
        ...values(yml, 'PRODUCT_BUNDLE_IDENTIFIER'),
        ...values(yml, 'bundleIdPrefix'),
        ...values(pbx, 'PRODUCT_BUNDLE_IDENTIFIER'),
      ]),
    ).toEqual(new Set([BUNDLE_ID]));
    const pods = [...apple('Podfile').matchAll(/^platform :ios, '([^']+)'/gm)].map((m) => m[1]); // the pods' own floor
    expect(pods).toHaveLength(1);
    expect(new Set([...values(yml, 'iOS'), ...values(pbx, 'IPHONEOS_DEPLOYMENT_TARGET'), ...pods])).toEqual(
      new Set([tauriIosConfig().bundle.iOS.minimumSystemVersion]),
    );
    expect(`${yml}${pbx}${apple('cinnabar_iOS/Info.plist')}${apple('ExportOptions.plist')}`).not.toMatch(
      /DEVELOPMENT_TEAM|developmentTeam|teamID/,
    ); // decision 6
  });

  it('R-488: Cargo.toml’s target table, build.rs’s `cfg(apple)`, the notifications capability and host.ts’s OS names name the same native OSes', () => {
    const cargo = nativeOses();
    const build = [
      ...(/matches!\(os\.as_deref\(\), Ok\(([^)]*)\)\)/.exec(tauri('build.rs'))?.[1] ?? '').matchAll(/"(\w+)"/g),
    ].map((m) => m[1]);
    const capability = (JSON.parse(tauri('capabilities/notifications.json')) as { platforms: string[] }).platforms.map(
      (p) => p.toLowerCase(),
    );
    expect(cargo.sort()).toEqual(['ios', 'macos']);
    expect(build.sort()).toEqual(cargo);
    expect(capability.sort()).toEqual(cargo);
    // review F4 of fbd8c09: each such OS's build offers reminders, so host.ts names its OS for the words.
    for (const os of cargo)
      expect(
        hostOf(
          { os, phraseStore: true, notifier: true, wakes: os === 'ios', log: true, updateCheck: false, links: true },
          { camera: false },
        ).notifier,
        os,
      ).not.toBeNull();
  });

  it('plistKeys reads a plist’s keys, a dict whole, and refuses one whose value it can’t read', () => {
    const plist = (inner: string) => `<?xml version="1.0"?><plist version="1.0"><dict>${inner}</dict></plist>`;
    expect(
      plistKeys(
        plist('<key>A</key><string>x</string><key>B</key><false/><key>C</key><array><string>y</string></array>'),
      ),
    ).toEqual(
      new Map([
        ['A', '<string>x</string>'],
        ['B', '<false/>'],
        ['C', '<array><string>y</string></array>'],
      ]),
    );
    expect(() => plistKeys(plist('<key>A</key><integer>1</integer>'))).toThrow();
    expect(() => plistKeys(plist('<key>A</key><date>2026-11-26T00:00:00Z</date>'))).toThrow();
    expect(() => plistKeys(plist('<key>A</key><string>x</string><key>B</key><integer>1</integer>'))).toThrow();
    expect(
      plistKeys(
        plist(
          '<key>A</key><dict><key>B</key><dict><key>C</key><true/></dict></dict><!-- a note --><key>D</key><false/>',
        ),
      ),
    ).toEqual(
      new Map([
        ['A', '<dict><key>B</key><dict><key>C</key><true/></dict></dict>'],
        ['D', '<false/>'],
      ]),
    );
    expect(
      plistKeys(plist('<key>A</key><array><dict><key>B</key><array><string>x</string></array></dict></array>')),
    ).toEqual(new Map([['A', '<array><dict><key>B</key><array><string>x</string></array></dict></array>']])); // [UI-124]'s URL types
  });

  it('R-489, R-491: Info.ios.plist holds every Info.plist key of ours, and the committed Info.plist holds them; the scanner’s camera string is among them', () => {
    const ours = plistKeys(readFileSync(join(REPO_ROOT, 'apps/app/src-tauri/Info.ios.plist'), 'utf8'));
    const built = plistKeys(
      readFileSync(join(REPO_ROOT, 'apps/app/src-tauri/gen/apple/cinnabar_iOS/Info.plist'), 'utf8'),
    );
    for (const [key, value] of ours) expect(built.get(key), key).toBe(value);
    // Every other key is Xcode's own (`CFBundle…`) or `tauri ios init`'s, from project.yml's `info.properties`.
    const yml = readFileSync(join(REPO_ROOT, 'apps/app/src-tauri/gen/apple/project.yml'), 'utf8');
    const generated = new Set(
      [...(/properties:\n((?: {8}.*\n)+)/.exec(yml)?.[1] ?? '').matchAll(/^ {8}([\w~]+):/gm)].map((m) => m[1]),
    );
    for (const key of built.keys())
      if (!ours.has(key)) expect(key.startsWith('CFBundle') || generated.has(key), key).toBe(true);
    // R-491 (review F1 of fbd8c09): a native build offers Join's scanner (`hostOf`) only where its plist has the string
    // iOS asks before opening the camera: iOS's, from Info.ios.plist; the Mac's has none.
    const camera = ours.has('NSCameraUsageDescription');
    for (const os of [...nativeOses(), 'linux'])
      expect(
        hostOf(
          { os, phraseStore: true, notifier: true, wakes: os === 'ios', log: true, updateCheck: false, links: true },
          { camera: true },
        ).scanner,
        os,
      ).toBe(os === 'ios' && camera);
    expect(camera).toBe(true);
    // [UI-108] ADR 208, ADR 231: the wakes iOS gives only to an app that declares each mode and each task's identifier
    // (`background.rs`'s: the bundle id's and the kind's), registered before Tauri starts (ADR 236 decision 2)
    // ADR 236 decision 1: the scene lifecycle, one scene of tao's delegate, so the window is born in its scene (the
    // share sheet laid out whole); the built plist holds it too (above)
    expect(ours.get('UIApplicationSceneManifest')).toBe(
      '<dict><key>UIApplicationSupportsMultipleScenes</key><false/><key>UISceneConfigurations</key><dict>' +
        '<key>UIWindowSceneSessionRoleApplication</key><array><dict><key>UISceneConfigurationName</key>' +
        '<string>DefaultConfiguration</string><key>UISceneDelegateClassName</key><string>TaoSceneDelegate</string>' +
        '</dict></array></dict></dict>',
    );
    expect([ours.get('UIBackgroundModes'), ours.get('BGTaskSchedulerPermittedIdentifiers')]).toEqual([
      '<array><string>fetch</string><string>processing</string></array>',
      '<array><string>$(PRODUCT_BUNDLE_IDENTIFIER).refresh</string><string>$(PRODUCT_BUNDLE_IDENTIFIER).processing</string></array>',
    ]);
  });

  it('B-154 ADR 207 decisions 6 and 7: a TestFlight build merges its build number, and a fork its bundle id, at build time', () => {
    expect(iosReleaseConfig({ commitCount: 1234, env: {} })).toEqual({ bundle: { iOS: { bundleVersion: '1234' } } });
    expect(iosReleaseConfig({ commitCount: 7, env: { CINNABAR_BUNDLE_ID: ' org.example.todo ' } })).toEqual({
      identifier: 'org.example.todo',
      bundle: { iOS: { bundleVersion: '7' } },
    });
    expect(iosReleaseConfig({ commitCount: 7, env: { CINNABAR_BUNDLE_ID: '' } })).not.toHaveProperty('identifier');
    for (const bad of ['todo', 'org.example.my todo', 'org..example', 'org.example_todo']) {
      expect(() => iosReleaseConfig({ commitCount: 7, env: { CINNABAR_BUNDLE_ID: bad } }), bad).toThrow(
        'not a bundle id',
      );
    }
    for (const bad of [0, -1, 1.5, Number.NaN])
      expect(() => iosReleaseConfig({ commitCount: bad, env: {} }), String(bad)).toThrow(
        'a build number is a commit count',
      );
    // What the generated configs hold stays the committed default: the release config is never written into them.
    expect(tauriConfig().identifier).toBe(BUNDLE_ID);
  });

  it('ADR 219 decision 9: the Mac release build merges a fork’s bundle id, by the same rule, and nothing else', () => {
    expect([macReleaseConfig({}), macReleaseConfig({ CINNABAR_BUNDLE_ID: ' org.example.todo ' })]).toEqual([
      {},
      { identifier: 'org.example.todo' },
    ]);
    expect(() => macReleaseConfig({ CINNABAR_BUNDLE_ID: 'todo' })).toThrow('not a bundle id');
  });

  it('ADR 207: the iOS app ships a privacy manifest: Apple’s file-timestamp category for its own files (C617.1), no tracking, nothing collected', () => {
    // The binary reaches `stat` and `fstat` through Rust's standard library, sizing and finding the shell's files in its
    // own container; no other required-reason API (docs/reviews/2026-11-26-required-reason-apis.md).
    const manifest = tauri('gen/apple/cinnabar_iOS/PrivacyInfo.xcprivacy').replace(/\s+/g, '');
    expect(manifest).toContain(
      '<dict><key>NSPrivacyTracking</key><false/><key>NSPrivacyTrackingDomains</key><array/>' +
        '<key>NSPrivacyCollectedDataTypes</key><array/><key>NSPrivacyAccessedAPITypes</key><array><dict>' +
        '<key>NSPrivacyAccessedAPIType</key><string>NSPrivacyAccessedAPICategoryFileTimestamp</string>' +
        '<key>NSPrivacyAccessedAPITypeReasons</key><array><string>C617.1</string></array></dict></array></dict>',
    );
    // Copied into the app's bundle: a resource of the app's target in the committed Xcode project.
    const project = tauri('gen/apple/cinnabar.xcodeproj/project.pbxproj');
    const resources =
      /\/\* Begin PBXResourcesBuildPhase section \*\/([\s\S]*?)\/\* End PBXResourcesBuildPhase section \*\//.exec(
        project,
      )?.[1];
    expect(resources).toContain('/* PrivacyInfo.xcprivacy in Resources */');
    expect(project).toMatch(
      /\/\* PrivacyInfo\.xcprivacy \*\/ = \{isa = PBXFileReference; path = PrivacyInfo\.xcprivacy;/,
    );
  });
});
