/**
 * npm run deploy:web -- --project <name> [--relay wss://<host>]   builds the web app and uploads it to Cloudflare Pages
 *   as a production deployment (ADR 147 decision 1). Needs `npx wrangler login` once. Refuses another branch than main,
 *   uncommitted changes, or an unpushed HEAD. With --relay, first says whether the build speaks the relay's Evolu
 *   protocol, and warns when it doesn't (ADR 153).
 *   The hostname is attached once in Pages' dashboard; infra/web/README.md has the rest.
 */
import { execFileSync } from 'node:child_process';
import { appEvoluVersion, askRelay, deployProblem, deployState, projectArg, relayCheck, relayVersionUrl, wranglerArgs } from './lib/deploy-web';
import { git } from './lib/git';
import { REPO_ROOT } from './lib/paths';

const project = projectArg(process.argv.slice(2));
if (!project) throw new Error('Name the Pages project: npm run deploy:web -- --project <name>');
const problem = deployProblem(deployState(), 'the web app');
if (problem) throw new Error(problem);

const versionUrl = relayVersionUrl(process.argv.slice(2));
const relay = versionUrl && (await askRelay(versionUrl));
const check = relayCheck(await appEvoluVersion(), relay);
console[check.level === 'warning' ? 'warn' : 'log'](`deploy:web: ${check.level === 'warning' ? 'WARNING: ' : ''}${check.text}`);

execFileSync('npm', ['run', 'build', '-w', '@cinnabar/app'], { cwd: REPO_ROOT, stdio: 'inherit', env: { ...process.env, NODE_ENV: 'production' } });
const commit = git(['rev-parse', 'HEAD']);
execFileSync('npx', wranglerArgs({ project, dir: 'apps/app/dist', commit, message: git(['log', '-1', '--format=%s']) }), { cwd: REPO_ROOT, stdio: 'inherit' }); // the build's folder, from the repository (R-225)
