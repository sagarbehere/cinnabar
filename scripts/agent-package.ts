/**
 * npm run agent:package [-- --target <darwin-arm64|linux-x64|linux-arm64>]   [AGENT-42] the agent's downloads, in
 *   dist/agent: one `.tar.gz` per target (every target unless one is named), and `SHA256SUMS` beside them. The pinned
 *   Node is downloaded once into dist/agent-node and checked by its hash. A Mac download's SQLite is signed and
 *   notarized as the Mac app is: it needs release:mac's variables (APPLE_SIGNING_IDENTITY and the App Store Connect key).
 */
import { execFileSync } from 'node:child_process';
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { APP_VERSION } from '../packages/core/src/app-info';
import {
  AGENT_TARGETS,
  archiveFolder,
  archiveName,
  bundleAgent,
  codesignArgs,
  evoluTargetOf,
  LAYOUT,
  notaryZipArgs,
  pinnedNode,
  archivesIn,
  sha256Sums,
  stageTarget,
  thirdPartyText,
  writeArchive,
  type AgentTarget,
} from './lib/agent-package';
import { arg } from './lib/argv';
import { gatekeeperArgs, notarizeArgs, releaseKeys } from './lib/release-mac';
import { REPO_ROOT } from './lib/paths';

const named = arg('--target', process.argv, { needs: `--target takes one of ${AGENT_TARGETS.join(', ')}.` });
if (named !== undefined && !AGENT_TARGETS.includes(named as AgentTarget))
  throw new Error(`--target takes one of ${AGENT_TARGETS.join(', ')}, not ${named}.`);
const targets: readonly AgentTarget[] = named === undefined ? AGENT_TARGETS : [named as AgentTarget];

// [AGENT-42] a Mac download's SQLite is signed with the release's Developer ID and notarized, as the Mac app is
const keys = targets.some((t) => t.startsWith('darwin-')) ? releaseKeys(process.env, homedir()) : null;
if (keys && 'problem' in keys)
  throw new Error(`a Mac download is signed and notarized: ${keys.problem} (or --target linux-x64)`);

const out = join(REPO_ROOT, 'dist/agent');
const stage = join(out, 'stage');
rmSync(stage, { recursive: true, force: true }); // the other targets' downloads stay: a run adds its own
mkdirSync(stage, { recursive: true });
const bundles = join(stage, 'bundles');
const bundled = await bundleAgent(bundles);
for (const target of targets) {
  const folder = archiveFolder(APP_VERSION, target);
  const node = await pinnedNode(target, join(REPO_ROOT, 'dist/agent-node'));
  const thirdParty = thirdPartyText(bundled.packages, node.licence);
  stageTarget({ dir: join(stage, folder), target, bundled: bundles, node, thirdParty });
  if (target.startsWith('darwin-') && keys && !('problem' in keys)) {
    const sqlite = join(stage, folder, LAYOUT.sqlite(evoluTargetOf(target)));
    const zip = join(stage, 'notarize.zip');
    execFileSync('codesign', codesignArgs(sqlite, keys.identity), { stdio: 'inherit' });
    execFileSync('ditto', notaryZipArgs(sqlite, zip), { stdio: 'inherit' });
    console.log('agent:package: notarizing the SQLite (a few minutes)');
    execFileSync('xcrun', notarizeArgs(zip, keys), { stdio: 'inherit' });
    rmSync(zip);
    execFileSync('spctl', gatekeeperArgs(sqlite), { stdio: 'inherit' }); // as a Mac that downloaded it will decide
  }
  const archive = join(out, archiveName(APP_VERSION, target));
  writeArchive(archive, stage, folder);
  console.log(`agent:package: ${archive}`);
}
writeFileSync(join(out, 'SHA256SUMS'), sha256Sums(archivesIn(out, APP_VERSION)));
rmSync(stage, { recursive: true });
execFileSync('ls', ['-l', out], { stdio: 'inherit' });
