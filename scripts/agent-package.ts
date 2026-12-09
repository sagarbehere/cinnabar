/**
 * npm run agent:package [-- --target <darwin-arm64|linux-x64|linux-arm64>]   [AGENT-42] the agent's downloads, in
 *   dist/agent: one `.tar.gz` per target (every target unless one is named), and `SHA256SUMS` beside them. The pinned
 *   Node is downloaded once into dist/agent-node and checked by its hash. A Mac download's SQLite is signed and
 *   notarized as the Mac app is: it needs release:mac's variables (APPLE_SIGNING_IDENTITY and the App Store Connect key).
 */
import { execFileSync } from 'node:child_process';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { AGENT_VERSION } from '../packages/core/src/app-info';
import { AGENT_TARGETS, buildDownloads, macSigningSteps, type AgentTarget } from './lib/agent-package';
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
await buildDownloads({
  targets,
  out,
  version: AGENT_VERSION,
  macSigning:
    keys && !('problem' in keys)
      ? (sqlite, zip) =>
          macSigningSteps(sqlite, zip, {
            identity: keys.identity,
            notarize: notarizeArgs(zip, keys),
            assess: gatekeeperArgs(sqlite),
          })
      : null,
  say: (line) => console.log(`agent:package: ${line}`),
});
execFileSync('ls', ['-l', out], { stdio: 'inherit' });
