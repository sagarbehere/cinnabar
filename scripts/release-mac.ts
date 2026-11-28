/**
 * npm run release:mac [-- --without-full-run "<reason>"]   builds the Mac app's release (ADR 219 decision 9, amendment 2):
 *   for Apple Silicon, the update check compiled in, the app signed with a Developer ID and notarized by Tauri, the disk
 *   image signed, notarized, stapled and checked as Gatekeeper will; the files left in RELEASE_DIR with the commit
 *   they were built from. Then do the data check (docs/runbooks.md, "Mac releases") and record it.
 * npm run release:mac -- --publish   publishes those files as the GitHub release v<version>: refused without the data
 *   check's record for the version, or if code changed since the build.
 * Both refuse what the other deploys refuse (another branch, uncommitted changes, an unpushed HEAD) and a version not
 * newer than the latest release's. Needs APPLE_SIGNING_IDENTITY (a "Developer ID Application: …" identity) and the App
 * Store Connect API key TestFlight uses (APP_STORE_CONNECT_KEY_ID, APP_STORE_CONNECT_ISSUER_ID, its .p8 in
 * ~/.appstoreconnect/private_keys/); publishing needs `gh`, signed in.
 */
import { execFileSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { delimiter, dirname, join } from 'node:path';
import { APP_VERSION } from '../packages/core/src/app-info';
import { deployProblem, deployState, headDeployGate } from './lib/deploy-web';
import { findCargo } from './lib/format-rust';
import { changedPaths, git, isAncestor } from './lib/git';
import { REPO_ROOT } from './lib/paths';
import {
  BUILT_FROM_NAME,
  DMG_DIR,
  DMG_NAME,
  LATEST_NAME,
  RELEASE_DIR,
  dataCheckRecorded,
  gatekeeperArgs,
  latestTagArgs,
  latestTagOf,
  latestJson,
  macBuildArgs,
  notarizeArgs,
  publishProblem,
  publishStep,
  releaseCreateArgs,
  releaseEnv,
  releaseKeys,
  releaseNotes,
  releasePublishArgs,
  releaseStateArgs,
  releaseUploadArgs,
  theDmg,
  verifyArgs,
  versionProblem,
} from './lib/release-mac';
import { macReleaseConfig } from './lib/tauri-config';

const fail = (problem: string | null) => {
  if (problem) throw new Error(problem);
};
const run = (command: string, args: string[], env?: NodeJS.ProcessEnv) =>
  execFileSync(command, args, { stdio: 'inherit', cwd: REPO_ROOT, env: env ?? process.env });

fail(deployProblem(deployState(), 'the Mac app'));
/** `gh`'s answer, its errors on the console; null when it fails (a release that doesn't exist, for `view`). */
const ghRead = (args: string[], o: { allowFail?: boolean } = {}): string | null => {
  try {
    return execFileSync('gh', args, {
      cwd: REPO_ROOT,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', o.allowFail ? 'ignore' : 'inherit'],
    });
  } catch (error) {
    if (o.allowFail) return null;
    throw error;
  }
};
fail(versionProblem(APP_VERSION, latestTagOf(ghRead(latestTagArgs()) ?? '')));

const dmg = join(RELEASE_DIR, DMG_NAME);
const latest = join(RELEASE_DIR, LATEST_NAME);
const builtFromFile = join(RELEASE_DIR, BUILT_FROM_NAME);

if (process.argv.includes('--publish')) {
  const builtFrom = existsSync(builtFromFile) ? readFileSync(builtFromFile, 'utf8').trim() : null;
  const head = git(['rev-parse', 'HEAD']);
  fail(
    publishProblem({
      builtFrom,
      isAncestor: builtFrom !== null && isAncestor(builtFrom, head),
      pathsSince: builtFrom === null ? [] : changedPaths(builtFrom, head).map((c) => c.path),
    }),
  );
  if (!dataCheckRecorded(readFileSync(join(REPO_ROOT, 'docs/runbooks.md'), 'utf8'), APP_VERSION))
    throw new Error(
      `No data check is recorded for ${APP_VERSION}: install the build over the previous one, find the same account, and add "- Mac ${APP_VERSION}: data check passed <date>, …" under "Mac releases" in docs/runbooks.md (ADR 219 decision 10).`,
    );
  for (const file of [dmg, latest])
    if (!existsSync(file)) throw new Error(`${file} is missing: run \`npm run release:mac\` again.`);
  const links = JSON.parse(readFileSync(join(REPO_ROOT, 'project-links.json'), 'utf8')) as { website?: string };
  const step = publishStep(ghRead(releaseStateArgs(APP_VERSION), { allowFail: true }));
  if (typeof step === 'object') throw new Error(step.problem);
  if (step === 'create')
    run(
      'gh',
      releaseCreateArgs({
        version: APP_VERSION,
        files: [dmg, latest],
        notes: releaseNotes(links.website ?? null),
        commit: builtFrom ?? head,
      }),
    );
  else run('gh', releaseUploadArgs(APP_VERSION, [dmg, latest])); // a draft a stopped run left: its files again
  run('gh', releasePublishArgs(APP_VERSION));
  console.log(`release:mac: v${APP_VERSION} published, with ${DMG_NAME} and ${LATEST_NAME}.`);
} else {
  const gate = headDeployGate(process.argv.slice(2));
  if ('problem' in gate) throw new Error(gate.problem);
  const keys = releaseKeys(process.env, homedir());
  if ('problem' in keys) throw new Error(keys.problem);
  if (!existsSync(keys.keyPath)) throw new Error(`The API key's file isn't at ${keys.keyPath}.`);
  const head = git(['rev-parse', 'HEAD']);
  console.log(
    `release:mac: ${APP_VERSION} of ${head.slice(0, 7)}, ${gate.kind === 'full-run' ? `the full run of ${gate.commit.slice(0, 7)} passed` : `WITHOUT a full run (${gate.reason})`}`,
  );
  const cargo = findCargo(process.env, existsSync);
  const env = {
    ...releaseEnv(process.env, keys),
    PATH: cargo ? `${dirname(cargo)}${delimiter}${process.env.PATH ?? ''}` : process.env.PATH, // Tauri runs cargo
  };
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
  writeFileSync(latest, latestJson(APP_VERSION));
  writeFileSync(builtFromFile, `${head}\n`);
  console.log(
    `release:mac: ${dmg} checked, notarized and stapled. Next: the data check (docs/runbooks.md, "Mac releases"), its record committed and pushed, then \`npm run release:mac -- --publish\`.`,
  );
}
