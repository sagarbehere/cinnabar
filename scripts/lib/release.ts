/**
 * ADR 219 decision 9 and amendment 2, ADR 253 decision 2: a release of either kind, the app's (`npm run release:mac`,
 * `scripts/release-mac.ts` wiring it) and the agent's (`release-agent.ts` with `AGENT_RELEASE`): each kind's tags and
 * notes, its versions in order, its publishing, and the signing keys both sign with. The app's: a release build of the Mac app for Apple Silicon (decision 12), signed with a Developer ID and notarized; its disk
 * image signed, notarized and stapled; a GitHub release with the disk image under one name in every release
 * (`Cinnabar.dmg`) and `latest.json`, which the app's update check reads. The keys and the identity come from the
 * environment, never a file in the repo, so a fork releases under its own account.
 */
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { APP_DISPLAY_NAME } from '../../packages/core/src/app-info';
import { isNewerVersion, isVersion } from '../../packages/core/src/updates';
import { AGENT_TAG_PREFIX } from '../../packages/core/src/agent/update-notice';
import { appStoreConnectKey, type AppStoreKey } from './app-store-key';
import { headDeployGate, type DeployGate } from './deploy-web';
import { changedPaths, isAncestor } from './git';
import { isTestCode, REPO_ROOT } from './paths';
import { BUILD_REWRITES } from './testflight';
import { VERSION_SOURCE, withoutVersionBump, type FileAt } from './version-bump';
import { tauriMacosConfig } from './tauri-config';
import { markTagProblem } from './stored-forms';

/**
 * ADR 253 decision 2: the project's two kinds of release, each with its own tags, title and version, found among the
 * other's by its tag's prefix; only the app's is ever GitHub's latest, which the website's Mac download and the app's
 * update check follow.
 */
export interface ReleaseKind {
  prefix: 'v' | typeof AGENT_TAG_PREFIX;
  title: string;
  latest: boolean;
  /** Where its version is set, as a refusal names it. */
  versionName: 'APP_VERSION' | 'AGENT_VERSION';
  /** Its data check: the record's first word, how it is done, and the runbook's section that holds it. */
  dataCheck: { who: 'Mac' | 'Agent'; how: string; section: string };
  /**
   * Whether code committed after its build may stand between the build and its publishing: the Mac's release waits for
   * the App Store's review while `main` moves on (ADR 254 decision 1), publishing the files built and checked, tagged
   * at their commit; the agent's goes out at once.
   */
  laterCode: 'allowed' | 'refused';
}
export const APP_RELEASE: ReleaseKind = {
  prefix: 'v',
  title: APP_DISPLAY_NAME,
  latest: true,
  versionName: 'APP_VERSION',
  dataCheck: {
    who: 'Mac',
    how: 'install the build over the previous one, find the same account (ADR 219 decision 10)',
    section: 'Mac releases',
  },
  laterCode: 'allowed',
};
export const AGENT_RELEASE: ReleaseKind = {
  prefix: AGENT_TAG_PREFIX,
  title: `${APP_DISPLAY_NAME} agent`,
  latest: false,
  versionName: 'AGENT_VERSION',
  dataCheck: {
    who: 'Agent',
    how: 'update a joined install to this build, find the same account (on the Mac, its first start offline, the SQLite loading with no question)',
    section: 'Agent releases',
  },
  laterCode: 'refused',
};

/** A release's tag: `v0.11.0`, `agent-v0.1.0`. */
export const releaseTag = (kind: ReleaseKind, version: string): string => `${kind.prefix}${version}`;

/** The disk image's one name in every release, so the latest release's file always has the same address. */
export const DMG_NAME = `${APP_DISPLAY_NAME}.dmg`;
/** The file the app's check reads: `{"version": "…"}`. */
export const LATEST_NAME = 'latest.json';
/** Where the Mac app's release's two files are put together before they go up. */
export const RELEASE_DIR = join(REPO_ROOT, 'apps/app/src-tauri/target/release-mac');
/** Apple Silicon only (decision 12). */
const MAC_TARGET = 'aarch64-apple-darwin';
/** Where `tauri build` leaves the disk image for that target. */
export const DMG_DIR = join(REPO_ROOT, `apps/app/src-tauri/target/${MAC_TARGET}/release/bundle/dmg`);

export interface ReleaseKeys extends AppStoreKey {
  /** The Developer ID Application identity's name, as the keychain lists it. */
  identity: string;
}

/**
 * The identity to sign with and the App Store Connect API key to notarize with (the one TestFlight uploads with), or
 * what is missing. Only a Developer ID Application identity: a development identity's app wouldn't open elsewhere.
 */
export function releaseKeys(env: NodeJS.ProcessEnv, home: string): ReleaseKeys | { problem: string } {
  const keys = namedKeys(env, home);
  if ('problem' in keys || existsSync(keys.keyPath)) return keys;
  return { problem: `The API key's file isn't at ${keys.keyPath}.` };
}

/** The identity and API key the environment names, before its key's file is looked for. */
function namedKeys(env: NodeJS.ProcessEnv, home: string): ReleaseKeys | { problem: string } {
  const key = appStoreConnectKey(env, home, {
    name: 'APPLE_SIGNING_IDENTITY',
    missing: 'APPLE_SIGNING_IDENTITY (your "Developer ID Application: …" identity)',
    where: 'the identity `security find-identity -v -p codesigning` lists (the key is the one TestFlight uses)',
  });
  if ('problem' in key) return key;
  const { own: identity, ...rest } = key;
  if (!identity.startsWith('Developer ID Application:'))
    return {
      problem: `APPLE_SIGNING_IDENTITY is "${identity}": a release is signed with a "Developer ID Application: …" identity, so it opens on any Mac.`,
    };
  return { identity, ...rest };
}

/** `gh`'s arguments for the published releases' tags, newest first, as JSON (`latestTagOf` picks a kind's). */
export const latestTagArgs = (): string[] => [
  'release',
  'list',
  '--exclude-drafts',
  '--limit',
  '100',
  '--json',
  'tagName',
];

/** `gh`'s arguments for the tag of GitHub's latest release, the one its "latest" address and the app's download follow. */
const githubLatestArgs = (): string[] => ['release', 'view', '--json', 'tagName', '--jq', '.tagName'];

/** ADR 253 decision 2: whether `tag` is a release of `kind`: its prefix, then a digit (an `agent-v` tag isn't a `v` one). */
const isTagOf = (tag: string, kind: ReleaseKind): boolean =>
  tag.startsWith(kind.prefix) && /^[0-9]/.test(tag.slice(kind.prefix.length));

/** ADR 253 decision 2: why GitHub's latest release, after an agent's was published, isn't the app's, or null. */
export const latestIsAppProblem = (tag: string): string | null =>
  isTagOf(tag.trim(), APP_RELEASE)
    ? null
    : `GitHub's latest release is now ${tag.trim()}, not the app's: mark the app's newest release latest again (gh release edit v<version> --latest).`;

/** The published releases' tags in `latestTagArgs`' output, newest first (none: no release yet). */
export const releaseTags = (output: string): string[] =>
  output.trim() ? (JSON.parse(output) as { tagName: string }[]).map((r) => r.tagName) : [];

/**
 * ADR 253 decision 2: the newest release's tag of `kind` in `latestTagArgs`' output (the other kind's releases between
 * them are passed over), or null when there is none yet.
 */
export const latestTagOf = (output: string, kind: ReleaseKind): string | null =>
  releaseTags(output).find((t) => isTagOf(t, kind)) ?? null;
/**
 * Why `version` can't be released after the latest release's tag (`v0.9.0`; none: the first release), or null: a
 * version is released once, and never one lower (decision 5's rule, here without the updater: no downgrade offered).
 * Newer as the app's own check reads it (core's `isNewerVersion`), so every release offered shows its banner.
 */
export function versionProblem(version: string, latestTag: string | null, kind: ReleaseKind): string | null {
  if (!isVersion(version))
    return `The version is "${version}", not three numbers (${kind.versionName}, packages/core/src/app-info.ts).`;
  if (latestTag === null) return null;
  const theirs = latestTag.startsWith(kind.prefix) ? latestTag.slice(kind.prefix.length) : '';
  if (!isVersion(theirs))
    return `The latest release's tag is "${latestTag}", not ${kind.prefix} and three numbers: release by hand.`;
  if (isNewerVersion(version, theirs)) return null;
  return `${version} isn't newer than the latest release, ${latestTag}: raise ${kind.versionName} in a release commit first.`;
}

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

/**
 * The GitHub release of either kind, made as a draft with all its files and published only once they are up (decision
 * 9), so "the latest release" never points at missing files. Its notes are the version's changelog section, the app's
 * (`releaseNotes`) or the agent's (`agentReleaseNotes`).
 */
export const releaseCreateArgs = (o: {
  kind: ReleaseKind;
  version: string;
  files: readonly string[];
  notes: string;
  commit: string;
}): string[] => [
  'release',
  'create',
  releaseTag(o.kind, o.version),
  ...o.files,
  '--target',
  o.commit,
  '--draft',
  '--latest=false', // a draft is never latest; publishing sets it (`releasePublishArgs`), the app's alone
  '--title',
  `${o.kind.title} ${o.version}`,
  '--notes',
  o.notes,
];

/** A draft left by an earlier `--publish` that stopped part way: its files put up again, replacing what is there. */
export const releaseUploadArgs = (kind: ReleaseKind, version: string, files: readonly string[]): string[] => [
  'release',
  'upload',
  releaseTag(kind, version),
  ...files,
  '--clobber',
];

/** `gh`'s arguments asking whether the release exists already (a draft from a stopped run), and whether it is one. */
export const releaseStateArgs = (kind: ReleaseKind, version: string): string[] => [
  'release',
  'view',
  releaseTag(kind, version),
  '--json',
  'isDraft',
  '--jq',
  '.isDraft',
];

/** What `--publish` does with the release as `releaseStateArgs` found it: none yet, a draft to finish, or published. */
export function publishStep(found: string | null, kind: ReleaseKind): 'create' | 'finish' | { problem: string } {
  if (found === null) return 'create';
  if (found.trim() === 'true') return 'finish';
  return { problem: `That release is published already: raise ${kind.versionName} for another.` };
}

/** Publishes the draft: GitHub's latest only for the app's (ADR 253 decision 2; GitHub marks a release latest unless told). */
export const releasePublishArgs = (kind: ReleaseKind, version: string): string[] => [
  'release',
  'edit',
  releaseTag(kind, version),
  '--draft=false',
  `--latest=${kind.latest}`,
];

/** The calls to `gh` a release's publishing makes (`gh.ts`'s own; a test's record them). */
export interface ReleaseGh {
  read: (args: readonly string[]) => string;
  run: (args: readonly string[]) => void;
  state: (args: readonly string[]) => string | null;
}

/**
 * Decision 9, ADR 253 decision 2: publishes the release of `kind` and `version` with exactly `files`, for both kinds: a
 * draft made with them at `commit` (its `notes` read only then), or a stopped run's draft given them again; then
 * published, and GitHub's latest checked to be still the app's.
 */
export function publishRelease(
  o: { kind: ReleaseKind; version: string; files: readonly string[]; notes: () => string; commit: string },
  gh: ReleaseGh,
): void {
  const step = publishStep(gh.state(releaseStateArgs(o.kind, o.version)), o.kind);
  if (typeof step === 'object') throw new Error(step.problem);
  if (step === 'create') gh.run(releaseCreateArgs({ ...o, notes: o.notes() }));
  else gh.run(releaseUploadArgs(o.kind, o.version, o.files)); // a draft a stopped run left: its files again
  gh.run(releasePublishArgs(o.kind, o.version));
  failOn(latestIsAppProblem(gh.read(githubLatestArgs())));
}

/** A release tool's refusal: `problem`, when there is one, stops it. */
export const failOn = (problem: string | null): void => {
  if (problem) throw new Error(problem);
};

/** The release's notes, written beside its files by the build from its commit, so publishing later reads none of HEAD's. */
export const NOTES_NAME = 'notes.md';

/** The commit the files in `RELEASE_DIR` were built from, written beside them by the build step. */
export const BUILT_FROM_NAME = 'built-from';

/**
 * Why the files built from `builtFrom` can't be published at HEAD, or null: HEAD is that commit, or comes after it
 * with only docs changed since (the data check's record, decision 10), so what goes out is what was checked; or with
 * code changed too, for a kind whose `laterCode` is allowed (the Mac's).
 */
export function publishProblem(o: {
  builtFrom: string | null;
  isAncestor: boolean;
  pathsSince: readonly string[];
  /** Where the release's files are built, and by which command: the app's or the agent's. */
  built: { dir: string; command: string };
  laterCode: ReleaseKind['laterCode'];
}): string | null {
  if (o.builtFrom === null) return `Nothing is built in ${o.built.dir}: run \`${o.built.command}\` first.`;
  if (!o.isAncestor)
    return `The files were built from ${o.builtFrom.slice(0, 7)}, which isn't behind HEAD: build again.`;
  const code = o.laterCode === 'allowed' ? [] : o.pathsSince.filter((p) => !p.startsWith('docs/'));
  if (code.length)
    return `Code changed since the build (${code.slice(0, 3).join(', ')}): build again, so what goes out is what was checked.`;
  return null;
}

/**
 * What a release's build needs before it starts, the app's and the agent's alike: HEAD's gate (a passed full run, or
 * `--without-full-run "<reason>"`), and the signing keys in the environment, the API key's file where it is said to be;
 * else an error saying what is missing.
 */
export function buildNeeds(
  argv: readonly string[],
  env: NodeJS.ProcessEnv,
  home: string,
): { gate: DeployGate; keys: ReleaseKeys } {
  const gate = headDeployGate(argv);
  if ('problem' in gate) throw new Error(gate.problem);
  const keys = releaseKeys(env, home);
  if ('problem' in keys) throw new Error(keys.problem);
  return { gate, keys };
}

/**
 * The commit the release's files in `dir` were built from (`BUILT_FROM_NAME`, which the build writes), once
 * `publishProblem` finds them publishable at `head`; else an error saying why, naming `command`, which builds them.
 */
export function builtCommit(o: { dir: string; command: string; kind: ReleaseKind; head: string }): string {
  const file = join(o.dir, BUILT_FROM_NAME);
  const builtFrom = existsSync(file) ? readFileSync(file, 'utf8').trim() : null;
  const behind = builtFrom !== null && isAncestor(builtFrom, o.head);
  const problem = publishProblem({
    builtFrom,
    isAncestor: behind,
    pathsSince: behind ? changedPaths(builtFrom, o.head).map((c) => c.path) : [], // a commit not behind HEAD has no diff to read
    built: { dir: o.dir, command: o.command },
    laterCode: o.kind.laterCode,
  });
  if (problem !== null || builtFrom === null) throw new Error(problem ?? `Nothing is built in ${o.dir}.`);
  return builtFrom;
}

/** Where each version's changes are told, for people (`## [<version>] - <date>` sections). */
export const CHANGELOG_PATH = 'docs/CHANGELOG.md';
/** The longest notes GitHub takes for a release, in characters. */
export const RELEASE_NOTES_LIMIT = 125_000;

/**
 * A version's section of the changelog, without its heading, or why there is none: what the release tells of the
 * version (the website's privacy policy points to the releases for what a version changed), so an empty one is refused,
 * and one whose notes would be longer than GitHub takes, before the build rather than at its end.
 */
export function versionChanges(
  changelog: string,
  version: string,
  path: string = CHANGELOG_PATH,
): { section: string } | { problem: string } {
  const lines = changelog.split('\n');
  const start = lines.findIndex((l) => l.startsWith(`## [${version}]`));
  const end = lines.findIndex((l, i) => i > start && l.startsWith('## '));
  const section =
    start < 0
      ? ''
      : lines
          .slice(start + 1, end < 0 ? undefined : end)
          .join('\n')
          .trim();
  return section === ''
    ? {
        problem: `${path} has no changes for ${version} (a \`## [${version}] - <date>\` section): the release's notes are that section.`,
      }
    : releaseNotes(section).length > RELEASE_NOTES_LIMIT
      ? {
          problem: `${path}'s section for ${version} makes notes of ${releaseNotes(section).length} characters, more than GitHub's ${RELEASE_NOTES_LIMIT}: shorten it.`,
        }
      : { section };
}

/** The release's notes: the version's changelog section, then how to install. */
export function releaseNotes(section: string): string {
  const install = `Open ${DMG_NAME} and drag ${APP_DISPLAY_NAME} into Applications. Apple Silicon Macs, macOS ${tauriMacosConfig().bundle.macOS.minimumSystemVersion.replace(/\.0$/, '')} or later.`;
  return `${section}\n\n## Install\n\n${install}`;
}

/** ADR 254 decision 4: the flag that publishes a Mac-only fix ahead of the mark, with why. */
export const MAC_ONLY_FLAG = '--mac-only';

/** The Mac's shell: its Rust and its config, but what only the iOS app builds or reads (`isIosOnly`). */
const MAC_SHELL = 'apps/app/src-tauri/';
/** The Mac's release files: its release script and the rules beside it. */
const MAC_RELEASE_FILES = ['scripts/release-mac.ts', 'scripts/lib/release.ts'];
/** The shell's Rust root, whose `mod` lines say which modules each system builds. */
const SHELL_LIB = 'apps/app/src-tauri/src/lib.rs';

/** The shell's modules only the iOS app builds: each `mod` under `#[cfg(target_os = "ios")]` in `lib`'s text. */
export const iosOnlyModules = (lib: string): string[] =>
  [...lib.matchAll(/#\[cfg\(target_os = "ios"\)\]\s*\n\s*(?:pub )?mod (\w+);/g)].map(
    (m) => `apps/app/src-tauri/src/${m[1]}.rs`,
  );

/** Whether `path`, in the shell, is the iOS app's alone: its generated project, a file named for iOS, an iOS-only module. */
const isIosOnly = (path: string, iosModules: readonly string[]): boolean =>
  path.startsWith(`${BUILD_REWRITES}/`) || /(^|[._/])ios([._/]|$)/i.test(path) || iosModules.includes(path);

/**
 * ADR 254 decision 4: why a Mac release can't go out ahead of the mark's `tag` as a Mac-only fix, or null. `paths` are
 * those changed since the tag to the commit the files were built from: each version file whose change is its version
 * line alone is set aside, each judged on its own (a Mac fix may change Cargo.lock beside a bump); every other must be
 * the Mac's alone, and one must be the Mac's own code (a fix with nothing for the Mac to build isn't one). No stored
 * form's owner can pass: storage, core and filter are no Mac path. `why` goes in the notes.
 */
export function macOnlyProblem(o: {
  tag: string;
  built: string;
  paths: readonly string[];
  fileAt: FileAt;
  why: string;
}): string | null {
  if (!o.why.trim()) return `${MAC_ONLY_FLAG} takes why the fix is the Mac's alone.`;
  const bumpOnly = (p: string) =>
    withoutVersionBump(p === VERSION_SOURCE ? [p] : [VERSION_SOURCE, p], o.fileAt, o.tag, o.built).length === 0;
  const changed = o.paths.filter((p) => !bumpOnly(p));
  const iosModules = iosOnlyModules(o.fileAt(o.built, SHELL_LIB) ?? '');
  // the Mac's own code: its shell, but what is the iOS app's alone
  const isMacCode = (p: string) => p.startsWith(MAC_SHELL) && !isIosOnly(p, iosModules);
  const shared = changed.filter(
    (p) => !(isMacCode(p) || MAC_RELEASE_FILES.includes(p) || isTestCode(p) || p.startsWith('docs/')),
  );
  if (shared.length)
    return `Not a Mac-only fix: since ${o.tag}, ${shared.slice(0, 5).join(', ')}${shared.length > 5 ? ', …' : ''} changed, which the other apps share. A Mac-only release goes out only from a commit holding nothing shared since ${o.tag}; else it waits for the next release's mark (ADR 254 decisions 1 and 4).`;
  if (!changed.some(isMacCode))
    return `Nothing of the Mac's own code changed since ${o.tag}: no Mac-only fix to release.`;
  return null;
}

/**
 * ADR 254 decision 4: why the Mac-only fix built from `built` can't go out against the newest `mark`, or null: there must
 * be a marked version, its tag in this clone, and `macOnlyProblem` content with what changed since.
 */
export function macOnlyRelease(o: {
  mark: { version: string } | null;
  built: string;
  why: string;
  inClone: (tag: string) => boolean;
  onGitHub?: (tag: string) => boolean;
  changed: (from: string, to: string) => string[];
  fileAt: FileAt;
}): string | null {
  if (o.mark === null) return `No native app version is marked yet: ${MAC_ONLY_FLAG} goes out ahead of a marked one.`;
  const tag = releaseTag(APP_RELEASE, o.mark.version);
  const missing = markTagProblem(tag, { inClone: o.inClone(tag), onGitHub: o.onGitHub?.(tag) });
  if (missing) return missing;
  return macOnlyProblem({ tag, built: o.built, paths: o.changed(tag, o.built), fileAt: o.fileAt, why: o.why });
}

/** ADR 254 decision 4: a Mac-only release's notes, saying why it went ahead of the other apps. */
export const macOnlyNotes = (notes: string, why: string): string =>
  `${notes}\n\nA fix for the Mac alone, ahead of the other apps: ${why.trim()}`;
