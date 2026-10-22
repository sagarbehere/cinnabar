/**
 * npm run deploy:web -- --project <name> [--relay wss://<host>]   builds the web app and uploads it to Cloudflare Pages
 *   as a production deployment (ADR 147 decision 1). Needs `npx wrangler login` once. Refuses another branch than main,
 *   uncommitted changes, or an unpushed HEAD. With --relay, first says whether the build speaks the relay's Evolu
 *   protocol, and warns when it doesn't (ADR 153).
 *   The hostname is attached once in Pages' dashboard; infra/web/README.md has the rest.
 */
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { evoluVersion } from '../infra/relay/version';
import { appProtocol, deployProblem, projectArg, relayAnswer, relayCheck, relayVersionUrl, wranglerArgs, type RelayAnswer } from './lib/deploy-web';
import { git, isAncestor } from './lib/git';
import { join } from 'node:path';
import { REPO_ROOT } from './lib/paths';

const project = projectArg(process.argv.slice(2));
if (!project) throw new Error('Name the Pages project: npm run deploy:web -- --project <name>');
const upstream = git(['rev-parse', '--abbrev-ref', '@{u}'], { allowFail: true });
const problem = deployProblem({
  branch: git(['rev-parse', '--abbrev-ref', 'HEAD']),
  status: git(['status', '--porcelain']),
  headPushed: upstream === null ? null : isAncestor('HEAD', '@{u}'),
});
if (problem) throw new Error(problem);

/** [SYNC-23] The relay's answer to `/version`, or why there is none. */
async function askRelay(url: URL): Promise<RelayAnswer> {
  const reached = await fetch(url, { signal: AbortSignal.timeout(10_000) }).then(
    (response) => ({ response }),
    (e: unknown) => ({ problem: `${url.href}: ${e instanceof Error ? e.message : String(e)}` }),
  );
  if ('problem' in reached) return reached;
  return relayAnswer(url, reached.response.status, await reached.response.text());
}

const versionUrl = relayVersionUrl(process.argv.slice(2));
const relay = versionUrl && (await askRelay(versionUrl));
const check = relayCheck(evoluVersion(JSON.parse(readFileSync(join(REPO_ROOT, 'packages/storage/package.json'), 'utf8')) as { dependencies: Record<string, string> }, await appProtocol()), relay);
console[check.level === 'warning' ? 'warn' : 'log'](`deploy:web: ${check.level === 'warning' ? 'WARNING: ' : ''}${check.text}`);

execFileSync('npm', ['run', 'build', '-w', '@cinnabar/app'], { cwd: REPO_ROOT, stdio: 'inherit', env: { ...process.env, NODE_ENV: 'production' } });
const commit = git(['rev-parse', 'HEAD']);
execFileSync('npx', wranglerArgs({ project, dir: 'apps/app/dist', commit, message: git(['log', '-1', '--format=%s']) }), { cwd: REPO_ROOT, stdio: 'inherit' }); // the build's folder, from the repository (R-225)
