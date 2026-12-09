/**
 * npm run release:mac [-- --without-full-run "<reason>"]   builds the Mac app's release (ADR 219 decision 9, amendment 2):
 *   for Apple Silicon, the update check compiled in, the app signed with a Developer ID and notarized by Tauri, the disk
 *   image signed, notarized, stapled and checked as Gatekeeper will; the files left in RELEASE_DIR with the commit
 *   they were built from. Then do the data check (docs/runbooks.md, "Mac releases") and record it.
 * npm run release:mac -- --publish   publishes those files as the GitHub release v<version>, the version, notes and
 *   build number of the commit they were built from: refused without the data check's record for the version, or
 *   until the mark of the version every native app is on names it and the App Store's build of that commit (ADR 254:
 *   the App Store first; code committed since the build is allowed, as the files are what was checked).
 * npm run release:mac -- --publish --mac-only "<why>"   ADR 254 decision 4: a fix for the Mac alone, ahead of the mark,
 *   refused unless everything changed since the marked version's tag is the Mac's (its shell, its release files,
 *   tests, docs); why goes in the notes.
 * The release's notes are the version's section of docs/CHANGELOG.md: both refuse a version without one.
 * Both refuse what the other deploys refuse (another branch, uncommitted changes, an unpushed HEAD) and a version not
 * newer than the latest release's. Needs APPLE_SIGNING_IDENTITY (a "Developer ID Application: …" identity) and the App
 * Store Connect API key TestFlight uses (APP_STORE_CONNECT_KEY_ID, APP_STORE_CONNECT_ISSUER_ID, its .p8 in
 * ~/.appstoreconnect/private_keys/); publishing needs `gh`, signed in.
 */
import { execFileSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { deployProblem, deployState, gateWords } from './lib/deploy-web';
import { pathWithCargo } from './lib/format-rust';
import { ghRead, ghRun, releaseState } from './lib/gh';
import { commitCount } from './lib/build-info';
import { arg } from './lib/argv';
import { changedPaths, commitExists, fileAt, git } from './lib/git';
import { REPO_ROOT } from './lib/paths';
import {
  BUILT_FROM_NAME,
  CHANGELOG_PATH,
  DMG_DIR,
  DMG_NAME,
  LATEST_NAME,
  MAC_ONLY_FLAG,
  macOnlyNotes,
  macOnlyProblem,
  NOTES_NAME,
  RELEASE_DIR,
  gatekeeperArgs,
  latestTagArgs,
  latestTagOf,
  latestJson,
  macBuildArgs,
  notarizeArgs,
  builtCommit,
  publishStep,
  APP_RELEASE,
  releaseCreateArgs,
  releaseEnv,
  buildNeeds,
  releaseNotes,
  releasePublishArgs,
  releaseStateArgs,
  releaseTag,
  releaseUploadArgs,
  theDmg,
  verifyArgs,
  versionChanges,
  versionProblem,
} from './lib/release-mac';
import { dataCheckProblem, everyAppOn, markProblem, runbooksText } from './lib/runbook-records';
import { macReleaseConfig } from './lib/tauri-config';
import { readAppVersion, VERSION_SOURCE, withoutVersionBump } from './lib/version-bump';

const fail = (problem: string | null) => {
  if (problem) throw new Error(problem);
};
const run = (command: string, args: string[], env?: NodeJS.ProcessEnv) =>
  execFileSync(command, args, { stdio: 'inherit', cwd: REPO_ROOT, env: env ?? process.env });

fail(deployProblem(deployState(), 'the Mac app'));

const dmg = join(RELEASE_DIR, DMG_NAME);
const latest = join(RELEASE_DIR, LATEST_NAME);
const builtFromFile = join(RELEASE_DIR, BUILT_FROM_NAME);
const head = git(['rev-parse', 'HEAD']);
const publishing = process.argv.includes('--publish');
const macOnly = arg(MAC_ONLY_FLAG, process.argv, { needs: `${MAC_ONLY_FLAG} takes why the fix is the Mac's alone.` });
if (macOnly !== undefined && !publishing) throw new Error(`${MAC_ONLY_FLAG} is for --publish: build as usual.`);
const builtFrom = publishing
  ? builtCommit({ dir: RELEASE_DIR, command: 'npm run release:mac', kind: APP_RELEASE, head })
  : null;
// ADR 254 decision 1: publishing releases the files built, so their commit's version and notes, not HEAD's
const from = builtFrom ?? head;
const version = readAppVersion(fileAt(from, VERSION_SOURCE) ?? '');
if (version === null) throw new Error(`${from.slice(0, 7)}'s ${VERSION_SOURCE} names no APP_VERSION: release by hand.`);
fail(versionProblem(version, latestTagOf(ghRead(latestTagArgs()), APP_RELEASE), APP_RELEASE));
const changes = versionChanges(fileAt(from, CHANGELOG_PATH) ?? '', version);
if ('problem' in changes) throw new Error(changes.problem); // before the build too, so a release isn't stopped at its end
const notesFile = join(RELEASE_DIR, NOTES_NAME);

if (publishing) {
  const runbooks = runbooksText();
  const build = commitCount({ rev: from });
  const mark = everyAppOn(runbooks);
  if (macOnly === undefined) fail(markProblem(mark, version, build));
  else {
    if (mark === null)
      throw new Error(`No native app version is marked yet: ${MAC_ONLY_FLAG} goes out ahead of a marked one.`);
    const tag = releaseTag(APP_RELEASE, mark.version);
    if (!commitExists(tag)) throw new Error(`${tag} isn't in this clone: git fetch --tags, then run again.`);
    const changed = changedPaths(tag, from).map((c) => c.path);
    fail(macOnlyProblem({ tag, paths: withoutVersionBump(changed, fileAt, tag, from), why: macOnly }));
  }
  fail(dataCheckProblem(runbooks, version, APP_RELEASE, build));
  for (const file of [dmg, latest, notesFile])
    if (!existsSync(file)) throw new Error(`${file} is missing: run \`npm run release:mac\` again.`);
  const step = publishStep(releaseState(releaseStateArgs(APP_RELEASE, version)), APP_RELEASE);
  if (typeof step === 'object') throw new Error(step.problem);
  if (step === 'create')
    ghRun(
      releaseCreateArgs({
        kind: APP_RELEASE,
        version,
        files: [dmg, latest],
        notes:
          macOnly === undefined
            ? readFileSync(notesFile, 'utf8') // written by the build, from its commit (the minimum macOS too)
            : macOnlyNotes(readFileSync(notesFile, 'utf8'), macOnly),
        commit: from,
      }),
    );
  else ghRun(releaseUploadArgs(APP_RELEASE, version, [dmg, latest])); // a draft a stopped run left: its files again
  ghRun(releasePublishArgs(APP_RELEASE, version));
  console.log(
    `release:mac: v${version} published, with ${DMG_NAME} and ${LATEST_NAME}. Next: the web app's deploy (ADR 254 decision 1).`,
  );
} else {
  const { gate, keys } = buildNeeds(process.argv.slice(2), process.env, homedir());
  console.log(`release:mac: ${version} of ${head.slice(0, 7)}, ${gateWords(gate)}`);
  const env = { ...releaseEnv(process.env, keys), PATH: pathWithCargo(process.env, existsSync) }; // Tauri runs cargo
  rmSync(DMG_DIR, { recursive: true, force: true });
  execFileSync('npx', macBuildArgs(macReleaseConfig()), { cwd: join(REPO_ROOT, 'apps/app'), stdio: 'inherit', env });
  const built = theDmg(existsSync(DMG_DIR) ? readdirSync(DMG_DIR) : []);
  if ('problem' in built) throw new Error(built.problem);
  rmSync(RELEASE_DIR, { recursive: true, force: true });
  mkdirSync(RELEASE_DIR, { recursive: true });
  copyFileSync(built.dmg, dmg);
  run('codesign', verifyArgs(dmg)); // Tauri signed it; checked before notarization
  run('xcrun', notarizeArgs(dmg, keys));
  run('xcrun', ['stapler', 'staple', dmg]);
  run('spctl', gatekeeperArgs(dmg));
  writeFileSync(latest, latestJson(version));
  writeFileSync(notesFile, releaseNotes(changes.section));
  writeFileSync(builtFromFile, `${head}\n`);
  console.log(
    `release:mac: ${dmg} checked, notarized and stapled. Next: the data check (docs/runbooks.md, "Mac releases"), its record (naming build ${commitCount({ rev: head })}) committed and pushed; once the App Store has ${version} live and its mark is written ("Every app on"), \`npm run release:mac -- --publish\`.`,
  );
}
