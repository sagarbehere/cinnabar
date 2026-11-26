/**
 * npm run testflight [-- --without-full-run "<reason>"] [--inspectable]   builds the iOS app for App Store Connect and
 *   uploads it, so
 *   TestFlight offers it (ADR 207 unit 6). Needs APPLE_DEVELOPMENT_TEAM and an App Store Connect API key
 *   (APP_STORE_CONNECT_KEY_ID, APP_STORE_CONNECT_ISSUER_ID, its .p8 where altool looks: ~/.appstoreconnect/private_keys/).
 *   Refuses what deploy:web refuses: another branch than main, uncommitted changes, an unpushed HEAD, a commit with no
 *   passing full run unless overridden (ADR 205). The build number is the commit count (B-154): App Store Connect takes
 *   each once, so a second upload of a commit needs a new commit. The committed Xcode project, which the build
 *   rewrites, is put back after it.
 */
import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync, rmSync } from 'node:fs';
import { delimiter, dirname, join } from 'node:path';
import { deployProblem, deployState, headDeployGate } from './lib/deploy-web';
import { findCargo } from './lib/format-rust';
import { commitCount } from './lib/build-info';
import { git } from './lib/git';
import { REPO_ROOT } from './lib/paths';
import { iosReleaseConfig } from './lib/tauri-config';
import { BUILD_REWRITES, IPA_DIR, altoolArgs, iosBuildArgs, theIpa, uploadKeys } from './lib/testflight';

/** The PATH with cargo's folder first, wherever `findCargo` found it; as it was when there is none (Tauri then says so). */
const withCargo = (env: NodeJS.ProcessEnv): string | undefined => {
  const cargo = findCargo(env, existsSync);
  return cargo ? `${dirname(cargo)}${delimiter}${env.PATH ?? ''}` : env.PATH;
};

const problem = deployProblem(deployState(), 'the iOS app');
if (problem) throw new Error(problem);
const gate = headDeployGate(process.argv.slice(2));
/** ADR 232 decision 6: the web view readable from Safari's inspector only in a build made to measure. */
const inspectable = process.argv.includes('--inspectable');
if ('problem' in gate) throw new Error(gate.problem);
const keys = uploadKeys(process.env);
if ('problem' in keys) throw new Error(keys.problem);

const count = commitCount();
const config = iosReleaseConfig({ commitCount: count });
console.log(
  `testflight: build ${count} of ${git(['rev-parse', '--short', 'HEAD'])}${inspectable ? ', inspectable' : ''}, ${gate.kind === 'full-run' ? `the full run of ${gate.commit.slice(0, 7)} passed` : `WITHOUT a full run (${gate.reason})`}`,
);

rmSync(IPA_DIR, { recursive: true, force: true });
try {
  execFileSync('npx', iosBuildArgs(config, { inspectable }), {
    cwd: join(REPO_ROOT, 'apps/app'),
    stdio: 'inherit',
    env: { ...process.env, PATH: withCargo(process.env) }, // Tauri runs cargo: on the PATH, or rustup's default
  });
} finally {
  git(['checkout', '--', BUILD_REWRITES]);
}
const built = theIpa(existsSync(IPA_DIR) ? readdirSync(IPA_DIR) : []);
if ('problem' in built) throw new Error(built.problem);
execFileSync('xcrun', altoolArgs(built.ipa, keys), { stdio: 'inherit' });
console.log(`testflight: build ${count} uploaded; App Store Connect processes it, then TestFlight offers it.`);
