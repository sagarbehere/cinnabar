/**
 * ADR 219 decision 9 and amendment 2: what `npm run release:mac` needs and runs (`scripts/release-mac.ts` only wires it).
 * A release build of the Mac app for Apple Silicon (decision 12), signed with a Developer ID and notarized; its disk
 * image signed, notarized and stapled; a GitHub release with the disk image under one name in every release
 * (`Cinnabar.dmg`) and `latest.json`, which the app's update check reads. The keys and the identity come from the
 * environment, never a file in the repo, so a fork releases under its own account.
 */
import { join } from 'node:path';
import { APP_DISPLAY_NAME } from '../../packages/core/src/app-info';
import { REPO_ROOT } from './paths';
import { tauriMacosConfig } from './tauri-config';

/** The disk image's one name in every release, so the latest release's file always has the same address. */
export const DMG_NAME = `${APP_DISPLAY_NAME}.dmg`;
/** The file the app's check reads: `{"version": "…"}`. */
export const LATEST_NAME = 'latest.json';
/** Where the release's two files are put together before they go up. */
export const RELEASE_DIR = join(REPO_ROOT, 'apps/app/src-tauri/target/release-mac');
/** Apple Silicon only (decision 12). */
const MAC_TARGET = 'aarch64-apple-darwin';
/** Where `tauri build` leaves the disk image for that target. */
export const DMG_DIR = join(REPO_ROOT, `apps/app/src-tauri/target/${MAC_TARGET}/release/bundle/dmg`);

export interface ReleaseKeys {
  /** The Developer ID Application identity's name, as the keychain lists it. */
  identity: string;
  keyId: string;
  issuer: string;
  /** The App Store Connect API key's `.p8`, which notarization reads. */
  keyPath: string;
}

/**
 * The identity to sign with and the App Store Connect API key to notarize with (the one TestFlight uploads with), or
 * what is missing. Only a Developer ID Application identity: a development identity's app wouldn't open elsewhere.
 */
export function releaseKeys(env: NodeJS.ProcessEnv, home: string): ReleaseKeys | { problem: string } {
  const read = (name: string) => env[name]?.trim() || null;
  const identity = read('APPLE_SIGNING_IDENTITY');
  const keyId = read('APP_STORE_CONNECT_KEY_ID');
  const issuer = read('APP_STORE_CONNECT_ISSUER_ID');
  const missing = [
    !identity && 'APPLE_SIGNING_IDENTITY (your "Developer ID Application: …" identity)',
    !keyId && 'APP_STORE_CONNECT_KEY_ID',
    !issuer && 'APP_STORE_CONNECT_ISSUER_ID',
  ].filter(Boolean);
  if (!identity || !keyId || !issuer)
    return {
      problem: `Set ${missing.join(', ')} first: the identity \`security find-identity -v -p codesigning\` lists, and the App Store Connect API key TestFlight uses, its .p8 file in ~/.appstoreconnect/private_keys/.`,
    };
  if (!identity.startsWith('Developer ID Application:'))
    return {
      problem: `APPLE_SIGNING_IDENTITY is "${identity}": a release is signed with a "Developer ID Application: …" identity, so it opens on any Mac.`,
    };
  return { identity, keyId, issuer, keyPath: join(home, '.appstoreconnect/private_keys', `AuthKey_${keyId}.p8`) };
}

/** `gh`'s arguments for the latest published release's tag: none printed when there is no release yet. */
export const latestTagArgs = (): string[] => [
  'release',
  'list',
  '--exclude-drafts',
  '--limit',
  '1',
  '--json',
  'tagName',
  '--jq',
  '.[0].tagName // empty',
];

/** The latest release's tag from `latestTagArgs`' output, or null when there is no release yet. */
export const latestTagOf = (output: string): string | null => output.trim() || null;

/** A version by its three numbers, as `app-info.ts` writes it and a release's tag carries it (`v0.9.0`). */
const VERSION = /^(\d+)\.(\d+)\.(\d+)$/;

/**
 * Why `version` can't be released after the latest release's tag (none: the first release), or null: a version is
 * released once, and never one lower (decision 5's rule, here without the updater: no downgrade offered).
 */
export function versionProblem(version: string, latestTag: string | null): string | null {
  const mine = VERSION.exec(version);
  if (!mine) return `The version is "${version}", not three numbers (packages/core/src/app-info.ts).`;
  if (latestTag === null) return null;
  const theirs = VERSION.exec(latestTag.replace(/^v/, ''));
  if (!theirs) return `The latest release's tag is "${latestTag}", not v and three numbers: release by hand.`;
  for (let i = 1; i <= 3; i++) {
    const d = Number(mine[i]) - Number(theirs[i]);
    if (d > 0) return null;
    if (d < 0) break;
  }
  return `${version} isn't newer than the latest release, ${latestTag}: raise APP_VERSION in a release commit first.`;
}

/**
 * Decision 10: the data check's record for `version` in docs/runbooks.md (a line `- Mac <version>: data check passed …`),
 * which the person writes after installing the build over the previous one and finding the same account.
 */
export const dataCheckRecorded = (runbooks: string, version: string): boolean =>
  runbooks.split('\n').some((line) => line.startsWith(`- Mac ${version}: data check passed`));

/**
 * `tauri build`'s arguments: the release build for Apple Silicon, its app and disk image, with the update check
 * compiled in (the `update-check` feature, amendment 2 point 5). Signing and notarizing the app is Tauri's, from the
 * environment `releaseEnv` gives it.
 */
export const macBuildArgs = (config: object): string[] => [
  'tauri',
  'build',
  '--target',
  MAC_TARGET,
  '--bundles',
  'app,dmg',
  '--features',
  'update-check',
  '--config',
  JSON.stringify(config),
];

/** Tauri's other ways to notarize, which would win over the API key if the caller's environment had them. */
const OTHER_NOTARY = ['APPLE_ID', 'APPLE_PASSWORD', 'APPLE_TEAM_ID'];

/** The environment Tauri signs and notarizes the app with (its own variable names), and nothing that overrides them. */
export function releaseEnv(base: NodeJS.ProcessEnv, keys: ReleaseKeys): NodeJS.ProcessEnv {
  const env = Object.fromEntries(Object.entries(base).filter(([name]) => !OTHER_NOTARY.includes(name)));
  return {
    ...env,
    APPLE_SIGNING_IDENTITY: keys.identity,
    APPLE_API_KEY: keys.keyId,
    APPLE_API_ISSUER: keys.issuer,
    APPLE_API_KEY_PATH: keys.keyPath,
  };
}

/** The one disk image a build left, or why there isn't one. */
export function theDmg(files: readonly string[]): { dmg: string } | { problem: string } {
  const dmgs = files.filter((f) => f.endsWith('.dmg'));
  if (dmgs.length !== 1)
    return { problem: `expected one disk image in ${DMG_DIR}, found ${dmgs.length ? dmgs.join(', ') : 'none'}` };
  return { dmg: join(DMG_DIR, dmgs[0] ?? '') };
}

/**
 * Tauri signs the disk image itself, with the same identity (`codesign` then refuses a second signature): its
 * signature is checked here, strictly, before it goes to notarization.
 */
export const verifyArgs = (dmg: string): string[] => ['--verify', '--strict', '--verbose=2', dmg];

/** The disk image notarized with the API key; `notarytool` waits for Apple's answer. */
export const notarizeArgs = (dmg: string, keys: ReleaseKeys): string[] => [
  'notarytool',
  'submit',
  dmg,
  '--key',
  keys.keyPath,
  '--key-id',
  keys.keyId,
  '--issuer',
  keys.issuer,
  '--wait',
];

/** Gatekeeper's own check of the stapled disk image: what a Mac that downloaded it will decide. */
export const gatekeeperArgs = (dmg: string): string[] => [
  '--assess',
  '--type',
  'open',
  '--context',
  'context:primary-signature',
  '--verbose',
  dmg,
];

/** The file the app's update check reads. */
export const latestJson = (version: string): string => `${JSON.stringify({ version })}\n`;

/**
 * The GitHub release, made as a draft with both files and published only once they are up (decision 9), so "the latest
 * release" never points at missing files. Its notes point to What's new on the website.
 */
export const releaseCreateArgs = (o: {
  version: string;
  files: readonly string[];
  notes: string;
  commit: string;
}): string[] => [
  'release',
  'create',
  `v${o.version}`,
  ...o.files,
  '--target',
  o.commit,
  '--draft',
  '--title',
  `${APP_DISPLAY_NAME} ${o.version}`,
  '--notes',
  o.notes,
];

/** A draft left by an earlier `--publish` that stopped part way: its files put up again, replacing what is there. */
export const releaseUploadArgs = (version: string, files: readonly string[]): string[] => [
  'release',
  'upload',
  `v${version}`,
  ...files,
  '--clobber',
];

/** `gh`'s arguments asking whether the release exists already (a draft from a stopped run), and whether it is one. */
export const releaseStateArgs = (version: string): string[] => [
  'release',
  'view',
  `v${version}`,
  '--json',
  'isDraft',
  '--jq',
  '.isDraft',
];

/** What `--publish` does with the release as `releaseStateArgs` found it: none yet, a draft to finish, or published. */
export function publishStep(found: string | null): 'create' | 'finish' | { problem: string } {
  if (found === null) return 'create';
  if (found.trim() === 'true') return 'finish';
  return { problem: 'That release is published already: raise APP_VERSION for another.' };
}

export const releasePublishArgs = (version: string): string[] => [
  'release',
  'edit',
  `v${version}`,
  '--draft=false',
  '--latest',
];

/** The commit the files in `RELEASE_DIR` were built from, written beside them by the build step. */
export const BUILT_FROM_NAME = 'built-from';

/**
 * Why the files built from `builtFrom` can't be published at HEAD, or null: HEAD is that commit, or comes after it
 * with only docs changed since (the data check's record, decision 10), so what goes out is what was checked.
 */
export function publishProblem(o: {
  builtFrom: string | null;
  isAncestor: boolean;
  pathsSince: readonly string[];
}): string | null {
  if (o.builtFrom === null) return `Nothing is built in ${RELEASE_DIR}: run \`npm run release:mac\` first.`;
  if (!o.isAncestor)
    return `The files were built from ${o.builtFrom.slice(0, 7)}, which isn't behind HEAD: build again.`;
  const code = o.pathsSince.filter((p) => !p.startsWith('docs/'));
  if (code.length)
    return `Code changed since the build (${code.slice(0, 3).join(', ')}): build again, so what goes out is what was checked.`;
  return null;
}

/** The release's notes: where its changes are told, for the person who opens the release. */
export function releaseNotes(website: string | null): string {
  const install = `Open ${DMG_NAME} and drag ${APP_DISPLAY_NAME} into Applications. Apple Silicon Macs, macOS ${tauriMacosConfig().bundle.macOS.minimumSystemVersion.replace(/\.0$/, '')} or later.`;
  return website ? `What's new: ${website.replace(/\/+$/, '')}/docs/whats-new\n\n${install}` : install;
}
