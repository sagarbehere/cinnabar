import { APP_DISPLAY_NAME, BUNDLE_ID } from '../../packages/core/src/app-info';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { REPO_ROOT } from '../../scripts/lib/paths';
import { APP_CSP, tauriConfig, tauriIosConfig, tauriMacosConfig } from '../../scripts/lib/tauri-config';

/** How Tauri lays a platform's file over the shared one: a JSON merge patch (RFC 7396), an array replaced whole. */
function mergePatch(base: unknown, patch: unknown): unknown {
  if (typeof patch !== 'object' || patch === null || Array.isArray(patch)) return patch;
  const out: Record<string, unknown> = typeof base === 'object' && base !== null && !Array.isArray(base) ? { ...(base as Record<string, unknown>) } : {};
  for (const [k, v] of Object.entries(patch)) out[k] = mergePatch(out[k], v);
  return out;
}

describe('the native apps’ configuration (ADR 093, ADR 207)', () => {
  it('[SYNC-18] [SYNC-19] the built app has a strict Content-Security-Policy; Tauri adds none in development, whose server sends its own', () => {
    const directives = new Map(APP_CSP.split('; ').map((d) => [d.split(' ')[0], d.split(' ').slice(1)]));
    expect(directives.get('default-src')).toEqual(["'self'"]);
    for (const none of ['object-src', 'base-uri', 'form-action', 'frame-ancestors']) expect(directives.get(none)).toEqual(["'none'"]);
    // A `*` only as the port of a relay on this machine: no host is a wildcard.
    expect(APP_CSP.replace(/ws:\/\/(localhost|127\.0\.0\.1):\*/g, '')).not.toMatch(/'unsafe-inline'|'unsafe-eval'|\*/);
    // [SYNC-19] Tauri's IPC, and the person's relay: any host over `wss:`, or this machine over `ws:` (ADR 137 decision 9).
    expect(directives.get('connect-src')).toEqual(["'self'", 'ipc:', 'http://ipc.localhost', 'wss:', 'ws://localhost:*', 'ws://127.0.0.1:*']);
    expect(tauriConfig().app.security).toEqual({ csp: APP_CSP, devCsp: null }); // the committed file is this config: `npm run gen:check`
  });

  it('[UI-108] ADR 207 decision 7: the Mac gets its window, its bundles and its oldest macOS from its own file; iOS shares the rest', () => {
    const mac = mergePatch(tauriConfig(), tauriMacosConfig()) as ReturnType<typeof tauriConfig> & ReturnType<typeof tauriMacosConfig>;
    expect(mac.app.windows).toEqual([{ title: APP_DISPLAY_NAME, width: 1280, height: 820, minWidth: 900, minHeight: 600, resizable: true }]);
    expect(mac.bundle).toMatchObject({ targets: ['app', 'dmg'], macOS: { minimumSystemVersion: '13.0' }, category: 'Productivity' });
    expect(mac.app.security).toEqual({ csp: APP_CSP, devCsp: null });
    const ios = mergePatch(tauriConfig(), tauriIosConfig()) as ReturnType<typeof tauriConfig> & ReturnType<typeof tauriIosConfig>;
    expect(ios.app.windows).toEqual([{ title: APP_DISPLAY_NAME }]); // the screen's size, not the Mac's window
    expect(ios.bundle).not.toHaveProperty('targets');
    expect(ios.bundle.iOS.minimumSystemVersion).toBe('15.0'); // ADR 207 decision 1: the notifications plugin's floor
    expect(JSON.stringify([tauriConfig(), tauriMacosConfig(), tauriIosConfig()])).not.toMatch(/developmentTeam/); // decision 6: only from the environment
  });

  it('ADR 207 decision 8 (review F2 of 972bae2): the committed Xcode project holds the configs’ bundle id, version and oldest iOS; a change to them reruns `tauri ios init`', () => {
    const apple = (path: string) => readFileSync(join(REPO_ROOT, 'apps/app/src-tauri/gen/apple', path), 'utf8');
    const values = (text: string, key: string) => [...text.matchAll(new RegExp(`\\b${key}\\s*[:=]\\s*"?([^";\\s]+)`, 'g'))].map((m) => m[1]);
    const yml = apple('project.yml');
    const pbx = apple('cinnabar.xcodeproj/project.pbxproj');
    expect(new Set([...values(yml, 'PRODUCT_BUNDLE_IDENTIFIER'), ...values(yml, 'bundleIdPrefix'), ...values(pbx, 'PRODUCT_BUNDLE_IDENTIFIER')])).toEqual(new Set([BUNDLE_ID]));
    expect(new Set([...values(yml, 'CFBundleShortVersionString'), ...values(yml, 'CFBundleVersion')])).toEqual(new Set([tauriConfig().version]));
    expect(new Set([...values(yml, 'iOS'), ...values(pbx, 'IPHONEOS_DEPLOYMENT_TARGET')])).toEqual(new Set([tauriIosConfig().bundle.iOS.minimumSystemVersion]));
    expect(`${yml}${pbx}${apple('cinnabar_iOS/Info.plist')}`).not.toMatch(/DEVELOPMENT_TEAM|developmentTeam/); // decision 6
  });

  it('R-488: Cargo.toml’s target table, build.rs’s `cfg(apple)` and the notifications capability name the same native OSes', () => {
    const tauri = (path: string) => readFileSync(join(REPO_ROOT, 'apps/app/src-tauri', path), 'utf8');
    const cargo = [...(/\[target\.'cfg\(any\(([^)]*)\)\)'\.dependencies\]/.exec(tauri('Cargo.toml'))?.[1] ?? '').matchAll(/target_os = "(\w+)"/g)].map((m) => m[1]);
    const build = [...(/matches!\(os\.as_deref\(\), Ok\(([^)]*)\)\)/.exec(tauri('build.rs'))?.[1] ?? '').matchAll(/"(\w+)"/g)].map((m) => m[1]);
    const capability = (JSON.parse(tauri('capabilities/notifications.json')) as { platforms: string[] }).platforms.map((p) => p.toLowerCase());
    expect(cargo.sort()).toEqual(['ios', 'macos']);
    expect(build.sort()).toEqual(cargo);
    expect(capability.sort()).toEqual(cargo);
  });

  it('R-489, R-491: Info.ios.plist holds every Info.plist key of ours, and the committed Info.plist holds them; the scanner’s camera string is among them', () => {
    const plistKeys = (text: string) => new Map([...text.matchAll(/<key>([^<]+)<\/key>\s*(<string>[^<]*<\/string>|<(?:true|false)\/>|<array>[\s\S]*?<\/array>)/g)].map((m) => [m[1] ?? '', (m[2] ?? '').replace(/\s+/g, '')] as const));
    const ours = plistKeys(readFileSync(join(REPO_ROOT, 'apps/app/src-tauri/Info.ios.plist'), 'utf8'));
    const built = plistKeys(readFileSync(join(REPO_ROOT, 'apps/app/src-tauri/gen/apple/cinnabar_iOS/Info.plist'), 'utf8'));
    for (const [key, value] of ours) expect(built.get(key), key).toBe(value);
    // Every other key is Xcode's own (`CFBundle…`) or `tauri ios init`'s, from project.yml's `info.properties`.
    const yml = readFileSync(join(REPO_ROOT, 'apps/app/src-tauri/gen/apple/project.yml'), 'utf8');
    const generated = new Set([...(/properties:\n((?: {8}.*\n)+)/.exec(yml)?.[1] ?? '').matchAll(/^ {8}([\w~]+):/gm)].map((m) => m[1]));
    for (const key of built.keys()) if (!ours.has(key)) expect(key.startsWith('CFBundle') || generated.has(key), key).toBe(true);
    // R-491: the iOS app offers Join's scanner (`hostOf`) only with the string iOS asks before opening the camera.
    expect(ours.has('NSCameraUsageDescription')).toBe(true);
  });
});
