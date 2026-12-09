/**
 * npm run deploy:web -- --project <name> [--relay wss://<host>]   builds the web app and uploads it to Cloudflare Pages
 *   as a production deployment (ADR 147 decision 1). Needs `npx wrangler login` once. Refuses another branch than main,
 *   uncommitted changes, an unpushed HEAD, or a commit with no passing full run unless overridden with
 *   `--without-full-run "<reason>"` (ADR 205). With --relay, first says whether the build speaks the relay's Evolu
 *   protocol, and warns when it doesn't (ADR 153). [SYNC-14] ADR 254 decision 3: refuses a synced column the version
 *   every native app is on (the mark, docs/runbooks.md) lacks, and a change since that version (or the last commit
 *   recorded as checked) to an owner of stored forms unless given `--stored-forms-checked "<what you checked>"`, which
 *   the deployment's message keeps and whose record line it prints to commit.
 *   The hostname is attached once in Pages' dashboard; infra/web/README.md has the rest.
 */
import { execFileSync } from 'node:child_process';
import {
  appEvoluVersion,
  askRelay,
  deployProblem,
  deployState,
  formsJudgedFrom,
  gateWords,
  headDeployGate,
  projectArg,
  PROJECT_NEEDED,
  relayCheck,
  relayVersionUrl,
  wranglerArgs,
} from './lib/deploy-web';
import { arg } from './lib/argv';
import { commitExists, git, isAncestor } from './lib/git';
import { APP_RELEASE, releaseTag } from './lib/release-mac';
import {
  checkedLine,
  everyAppOn,
  formsCheckedThrough,
  MARK_SECTION,
  RUNBOOKS_PATH,
  runbooksText,
} from './lib/runbook-records';
import { STORED_FORMS_CHECKED_FLAG, storedFormsProblem, storedFormsSince } from './lib/stored-forms';
import { REPO_ROOT } from './lib/paths';

const project = projectArg(process.argv.slice(2));
if (!project) throw new Error(PROJECT_NEEDED);
const problem = deployProblem(deployState(), 'the web app');
if (problem) throw new Error(problem);
const gate = headDeployGate(process.argv.slice(2));
if ('problem' in gate) throw new Error(gate.problem);
console.log(`deploy:web: ${gateWords(gate)}${gate.kind === 'override' ? "; the deployment's message records it" : ''}`);

// [SYNC-14] ADR 254 decision 3: nothing ahead of what the version every native app is on reads, unless the owner checked it
const head = git(['rev-parse', 'HEAD']);
const formsChecked =
  arg(STORED_FORMS_CHECKED_FLAG, process.argv, {
    needs: `${STORED_FORMS_CHECKED_FLAG} takes what you checked.`,
  })?.trim() || null;
const runbooks = runbooksText();
const mark = everyAppOn(runbooks);
const retry = `deploy with ${STORED_FORMS_CHECKED_FLAG} "<what you checked>"`;
if (mark === null) {
  if (formsChecked === null)
    throw new Error(
      `No native app version is marked yet ("${MARK_SECTION}" in ${RUNBOOKS_PATH}), so what the apps in people's hands read can't be judged: check that this commit writes nothing they can't read, then ${retry}.`,
    );
} else {
  const tag = releaseTag(APP_RELEASE, mark.version);
  if (!commitExists(tag))
    throw new Error(
      `${tag} isn't in this clone: git fetch --tags; if it isn't published yet, publish the Mac release first (ADR 254 decision 1).`,
    );
  const since = formsJudgedFrom({ tag, head, checked: formsCheckedThrough(runbooks), isAncestor });
  const { newColumns, owners } = storedFormsSince({ tag, since, head });
  const formsProblem = storedFormsProblem({ tag, newColumns, owners, reason: formsChecked ?? undefined, retry });
  if (formsProblem) throw new Error(formsProblem);
}
if (formsChecked !== null)
  console.log(
    `deploy:web: stored forms checked (${formsChecked}); the deployment's message records it. Record it, with the deploy log's line:\n  ${checkedLine(head.slice(0, 7), formsChecked)}`,
  );

const versionUrl = relayVersionUrl(process.argv.slice(2));
const relay = versionUrl && (await askRelay(versionUrl));
const check = relayCheck(await appEvoluVersion(), relay);
console[check.level === 'warning' ? 'warn' : 'log'](
  `deploy:web: ${check.level === 'warning' ? 'WARNING: ' : ''}${check.text}`,
);

execFileSync('npm', ['run', 'build', '-w', '@cinnabar/app'], {
  cwd: REPO_ROOT,
  stdio: 'inherit',
  env: { ...process.env, NODE_ENV: 'production' },
});
const commit = head;
execFileSync(
  'npx',
  wranglerArgs({
    project,
    dir: 'apps/app/dist',
    commit,
    message: git(['log', '-1', '--format=%s']),
    gate,
    formsChecked,
  }),
  { cwd: REPO_ROOT, stdio: 'inherit' },
); // the build's folder, from the repository (R-225)
