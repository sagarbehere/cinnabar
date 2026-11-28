/**
 * ADR 207 unit 6: what `npm run testflight` needs and runs (`scripts/testflight.ts` only wires it). The keys and the
 * team come from the environment, never a file in the repo (decision 6), so a fork uploads under its own account.
 */
import { join } from 'node:path';
import { appStoreConnectKey, type AppStoreKey } from './app-store-key';
import { REPO_ROOT } from './paths';

/**
 * The committed Xcode project, which a build rewrites (the team id, the bundle id, the build number, the export method
 * in ExportOptions.plist): put back whole after each, so no file of it keeps the team (decision 6). The tree was clean
 * before the build (`deployProblem`), so nothing else is lost.
 */
export const BUILD_REWRITES = 'apps/app/src-tauri/gen/apple';

/** Where `tauri ios build` leaves the device's IPA. */
export const IPA_DIR = join(REPO_ROOT, 'apps/app/src-tauri/gen/apple/build/arm64');

export interface UploadKeys extends AppStoreKey {
  team: string;
}

/**
 * The team to sign with and the App Store Connect API key to upload with, or what is missing. The key's file,
 * `AuthKey_<key id>.p8`, is where altool looks (`~/.appstoreconnect/private_keys`, among others).
 */
export function uploadKeys(env: NodeJS.ProcessEnv, home: string): UploadKeys | { problem: string } {
  const key = appStoreConnectKey(env, home, {
    name: 'APPLE_DEVELOPMENT_TEAM',
    missing: 'APPLE_DEVELOPMENT_TEAM (the team id)',
    where: 'your Apple Developer team id',
  });
  if ('problem' in key) return key;
  const { own: team, ...rest } = key;
  return { team, ...rest };
}

/**
 * `tauri ios build`'s arguments: a signed build for App Store Connect, with the build-time config (`iosReleaseConfig`);
 * the shell's `inspectable` feature (the web view readable from Safari, ADR 226 decision 3) only when asked for, by
 * `--inspectable`, for a build made to measure, never by default (ADR 232 decision 6).
 */
export const iosBuildArgs = (config: object, o: { inspectable: boolean }): string[] => [
  'tauri',
  'ios',
  'build',
  '--export-method',
  'app-store-connect',
  '--ci',
  ...(o.inspectable ? ['--features', 'inspectable'] : []),
  '--config',
  JSON.stringify(config),
];

/** The one IPA a build left, or why there isn't one. */
export function theIpa(files: readonly string[]): { ipa: string } | { problem: string } {
  const ipas = files.filter((f) => f.endsWith('.ipa'));
  if (ipas.length !== 1)
    return { problem: `expected one IPA in ${IPA_DIR}, found ${ipas.length ? ipas.join(', ') : 'none'}` };
  return { ipa: join(IPA_DIR, ipas[0] ?? '') };
}

/** altool's arguments: the IPA uploaded with the API key; it waits for App Store Connect to take it. */
export const altoolArgs = (ipa: string, keys: UploadKeys): string[] => [
  'altool',
  '--upload-package',
  ipa,
  '--api-key',
  keys.keyId,
  '--api-issuer',
  keys.issuer,
  '--wait',
];
