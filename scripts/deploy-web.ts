/**
 * npm run deploy:web -- --project <name>   builds the web app and uploads it to Cloudflare Pages as a production
 *   deployment (ADR 147 decision 1). Needs `npx wrangler login` once. Refuses another branch than main, uncommitted
 *   changes, or an unpushed HEAD.
 *   The hostname is attached once in Pages' dashboard; infra/web/README.md has the rest.
 */
import { execFileSync } from 'node:child_process';
import { deployProblem, projectArg, wranglerArgs } from './lib/deploy-web';
import { git } from './lib/git';

const project = projectArg(process.argv.slice(2));
if (!project) throw new Error('Name the Pages project: npm run deploy:web -- --project <name>');
const upstream = git(['rev-parse', '--abbrev-ref', '@{u}'], { allowFail: true });
const problem = deployProblem({
  branch: git(['rev-parse', '--abbrev-ref', 'HEAD']),
  status: git(['status', '--porcelain']),
  headPushed: upstream === null ? null : git(['merge-base', '--is-ancestor', 'HEAD', '@{u}'], { allowFail: true }) !== null,
});
if (problem) throw new Error(problem);

execFileSync('npm', ['run', 'build', '-w', '@cinnabar/app'], { stdio: 'inherit', env: { ...process.env, NODE_ENV: 'production' } });
const commit = git(['rev-parse', 'HEAD']);
execFileSync('npx', wranglerArgs({ project, dir: 'apps/app/dist', commit, message: git(['log', '-1', '--format=%s']) }), { stdio: 'inherit' });
