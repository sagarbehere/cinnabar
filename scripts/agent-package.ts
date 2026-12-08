/**
 * npm run agent:package [-- --target <darwin-arm64|linux-x64|linux-arm64>]   [AGENT-42] the agent's downloads, in
 *   dist/agent: one `.tar.gz` per target (every target unless one is named), and `SHA256SUMS` beside them. The pinned
 *   Node is downloaded once into dist/agent-node and checked by its hash.
 */
import { execFileSync } from 'node:child_process';
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { APP_VERSION } from '../packages/core/src/app-info';
import {
  AGENT_TARGETS,
  archiveFolder,
  archiveName,
  bundleAgent,
  pinnedNode,
  sha256Sums,
  stageTarget,
  thirdPartyText,
  writeArchive,
  type AgentTarget,
} from './lib/agent-package';
import { arg } from './lib/argv';
import { REPO_ROOT } from './lib/paths';

const named = arg('--target', process.argv, { needs: `--target takes one of ${AGENT_TARGETS.join(', ')}.` });
if (named !== undefined && !AGENT_TARGETS.includes(named as AgentTarget))
  throw new Error(`--target takes one of ${AGENT_TARGETS.join(', ')}, not ${named}.`);
const targets: readonly AgentTarget[] = named === undefined ? AGENT_TARGETS : [named as AgentTarget];

const out = join(REPO_ROOT, 'dist/agent');
const stage = join(out, 'stage');
rmSync(out, { recursive: true, force: true });
mkdirSync(stage, { recursive: true });
const bundles = join(stage, 'bundles');
const bundled = await bundleAgent(bundles);
const archives: string[] = [];
for (const target of targets) {
  const folder = archiveFolder(APP_VERSION, target);
  const node = await pinnedNode(target, join(REPO_ROOT, 'dist/agent-node'));
  const thirdParty = thirdPartyText(bundled.packages, node.licence);
  stageTarget({ dir: join(stage, folder), target, bundled: bundles, node, thirdParty });
  const archive = join(out, archiveName(APP_VERSION, target));
  writeArchive(archive, stage, folder);
  archives.push(archive);
  console.log(`agent:package: ${archive}`);
}
writeFileSync(join(out, 'SHA256SUMS'), sha256Sums(archives));
rmSync(stage, { recursive: true });
execFileSync('ls', ['-l', out], { stdio: 'inherit' });
