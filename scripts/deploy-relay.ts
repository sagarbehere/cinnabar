/**
 * npm run deploy:relay -- <user>@<server> [--relay wss://<public address>] [--port <n>]   [SYNC-25] B-105: updates a relay
 *   from this checkout in one command: infra/relay/README.md's three steps (copy, stage as you, install as root: one
 *   password), the relay's last log lines, then the server's own /health and /version, and with --relay the public
 *   /version checked against what was deployed and the app's protocol. Refuses a tree that isn't committed and pushed.
 */
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { appEvoluVersion, askRelay, deployProblem, deployState } from './lib/deploy-web';
import { pinnedEvolu } from '../infra/relay/version';
import { relayDeployArgs, relaySteps, relayVersionCheck, serverCheck, serverCommand } from './lib/deploy-relay';
import { REPO_ROOT } from './lib/paths';

const args = relayDeployArgs(process.argv.slice(2));
const problem = deployProblem(deployState(), 'the relay');
if (problem) throw new Error(problem);

for (const step of relaySteps(args.target)) {
  console.log(`deploy:relay: ${step.label}`);
  execFileSync(step.command, step.args, { cwd: REPO_ROOT, stdio: 'inherit' }); // the repository's infra/relay (R-225)
}
console.log('deploy:relay: the server’s own /health and /version');
execFileSync('ssh', [args.target, serverCommand(serverCheck(args.port))], { stdio: 'inherit' });
console.log();

if (!args.versionUrl) {
  console.log('deploy:relay: the public address not checked: name it with --relay wss://<host>.');
} else {
  const answer = await askRelay(args.versionUrl);
  if (!answer || 'problem' in answer) throw new Error(`deploy:relay: the public /version: ${answer?.problem ?? 'no answer'}`);
  const pins = JSON.parse(readFileSync(join(REPO_ROOT, 'infra/relay/package.json'), 'utf8')) as { dependencies: Record<string, string> };
  const app = await appEvoluVersion();
  const check = relayVersionCheck({ deployed: pinnedEvolu(pins), app, answered: answer.version });
  if (!check.ok) throw new Error(`deploy:relay: ${check.text}`);
  console.log(`deploy:relay: ${check.text}`);
}
