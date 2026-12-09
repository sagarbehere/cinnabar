/**
 * npm run release:agent [-- --stored-forms-checked "<what you checked>"]   ADR 253 decisions 2 and 3: the agent's
 *   downloads of AGENT_VERSION, every target's from HEAD, with SHA256SUMS and the feed, in dist/agent-release with the
 *   commit they were built from. Then do the data check (docs/runbooks.md, "Agent releases") and record it.
 * npm run release:agent -- --publish   publishes them as the GitHub release agent-v<version>, never GitHub's latest:
 *   refused without the data check's record, or when code changed since the build; the build's
 *   --stored-forms-checked reason and the app version it was checked against, kept beside its files, go in the notes.
 * npm run release:agent -- --check-feed   [AGENT-46] after publishing and the website's new forward: asks the website's
 *   /agent/latest.json until it answers AGENT_VERSION, or says what it answered after ten minutes.
 * The build and --publish refuse what the other deploys refuse (another branch, uncommitted changes, an unpushed HEAD; the build, no passed
 * full run), a version not newer than the latest agent release, a version without a section in apps/agent/CHANGELOG.md,
 * and a commit that may write what the version every native app is on can't read ([AGENT-42]; the mark, ADR 254). Signing needs release:mac's
 * variables (APPLE_SIGNING_IDENTITY and the App Store Connect key).
 */
import { existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { setTimeout as wait } from 'node:timers/promises';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { AGENT_VERSION } from '../packages/core/src/app-info';
import { agentFeedAddress, FEED_NAME, feedText } from '../packages/core/src/agent/update-notice';
import { AGENT_TARGETS, buildDownloads, macSigningSteps } from './lib/agent-package';
import { arg } from './lib/argv';
import { projectLinks } from './lib/build-info';
import { failureKind } from '../packages/storage/src/failure-words';
import { deployProblem, deployState, gateWords } from './lib/deploy-web';
import { ghRead, ghRun, releaseState } from './lib/gh';
import { changedPaths, commitExists, fileAt, git } from './lib/git';
import { REPO_ROOT } from './lib/paths';
import { dataCheckProblem, everyAppOn, MARK_SECTION, RUNBOOKS_PATH, runbooksText } from './lib/runbook-records';
import {
  AGENT_CHANGELOG_PATH,
  AGENT_RELEASE_DIR,
  agentReleaseFiles,
  appTagProblem,
  CHECKED_AGAINST_NAME,
  FEED_CHECK,
  feedCheckProblem,
  feedForwardLine,
  type FeedAnswer,
  agentReleaseNotes,
  SCHEMA_SNAPSHOT_PATH,
  STORED_FORMS_CHECKED_NAME,
  storedFormOwners,
  storedFormsProblem,
  syncedColumns,
} from './lib/release-agent';
import {
  AGENT_RELEASE,
  APP_RELEASE,
  BUILT_FROM_NAME,
  githubLatestArgs,
  latestIsAppProblem,
  latestTagArgs,
  latestTagOf,
  builtCommit,
  publishStep,
  releaseCreateArgs,
  buildNeeds,
  releasePublishArgs,
  releaseStateArgs,
  releaseTag,
  releaseUploadArgs,
  versionChanges,
  versionProblem,
} from './lib/release-mac';

const fail = (problem: string | null) => {
  if (problem) throw new Error(problem);
};

const links = projectLinks();

/** [AGENT-46] What the feed's `address` answers now, following its forwards. */
async function feedAnswer(address: string): Promise<FeedAnswer> {
  try {
    const answer = await fetch(address, {
      redirect: 'follow',
      cache: 'no-store',
      signal: AbortSignal.timeout(FEED_CHECK.timeoutMs),
    });
    return { status: answer.status, text: await answer.text() };
  } catch (e) {
    return { error: failureKind(e) }; // no answer is the check's to say: by its kind and code (`TypeError ← Error (ENOTFOUND)`)
  }
}

if (process.argv.includes('--check-feed')) {
  if (!links.website) throw new Error('project-links.json names no website: there is no feed to check ([AGENT-46]).');
  const address = agentFeedAddress(links.website);
  const until = Date.now() + FEED_CHECK.forMs;
  for (;;) {
    const problem = feedCheckProblem(address, await feedAnswer(address), AGENT_VERSION);
    if (problem === null) break;
    if (Date.now() >= until) throw new Error(`${problem} Is the website's forward written and deployed?`);
    console.log(`release:agent: ${problem} Asking again in ${FEED_CHECK.everyMs / 1000} s.`);
    await wait(FEED_CHECK.everyMs);
  }
  console.log(`release:agent: ${address} answers ${AGENT_VERSION}: the release is done.`);
  process.exit(0);
}

fail(deployProblem(deployState(), 'the agent'));
const releases = ghRead(latestTagArgs());
fail(versionProblem(AGENT_VERSION, latestTagOf(releases, AGENT_RELEASE), AGENT_RELEASE));
const changes = versionChanges(
  readFileSync(join(REPO_ROOT, AGENT_CHANGELOG_PATH), 'utf8'),
  AGENT_VERSION,
  AGENT_CHANGELOG_PATH,
);
if ('problem' in changes) throw new Error(changes.problem);

// ADR 253 decision 3, ADR 254 decision 2: what this commit may write, against the version every native app is on, as
// the build found it (kept beside its files, so --publish's notes name what was checked)
const publishing = process.argv.includes('--publish');
const checkedAgainstFile = join(AGENT_RELEASE_DIR, CHECKED_AGAINST_NAME);
const appVersion = publishing
  ? existsSync(checkedAgainstFile)
    ? readFileSync(checkedAgainstFile, 'utf8').trim()
    : null
  : (everyAppOn(runbooksText())?.version ?? null);
if (appVersion === null)
  throw new Error(
    publishing
      ? `The build kept no app version it was checked against (${checkedAgainstFile}): build again (npm run release:agent).`
      : `No native app version is marked yet ("${MARK_SECTION}" in ${RUNBOOKS_PATH}): the agent is checked against the version every native app is on (ADR 254).`,
  );
const appTag = releaseTag(APP_RELEASE, appVersion);
fail(
  appTagProblem(appTag, {
    inClone: commitExists(appTag),
    onGitHub: (JSON.parse(releases || '[]') as { tagName: string }[]).some((r) => r.tagName === appTag),
  }),
);
const head = git(['rev-parse', 'HEAD']);
const since = changedPaths(appTag, head).map((c) => c.path);
const before = fileAt(appTag, SCHEMA_SNAPSHOT_PATH);
if (before === null) throw new Error(`${appTag} has no ${SCHEMA_SNAPSHOT_PATH}: release by hand.`);
const newColumns = syncedColumns(readFileSync(join(REPO_ROOT, SCHEMA_SNAPSHOT_PATH), 'utf8')).filter(
  (c) => !syncedColumns(before).includes(c),
);
// the person's reason, given to the build and kept beside its files, so --publish releases what was checked
const reasonFile = join(AGENT_RELEASE_DIR, STORED_FORMS_CHECKED_NAME);
if (publishing && process.argv.includes('--stored-forms-checked'))
  throw new Error(
    '--stored-forms-checked is given to the build (npm run release:agent), which keeps it for --publish: build again with it.',
  );
const reason = publishing
  ? existsSync(reasonFile)
    ? readFileSync(reasonFile, 'utf8').trim()
    : undefined
  : arg('--stored-forms-checked', process.argv, { needs: '--stored-forms-checked takes what you checked.' });
const owners = storedFormOwners(since.map((path) => ({ path, text: fileAt(head, path) })));
fail(storedFormsProblem({ appTag, newColumns, owners, reason }));

const files = [...agentReleaseFiles(AGENT_VERSION), FEED_NAME].map((f) => join(AGENT_RELEASE_DIR, f));
const builtFromFile = join(AGENT_RELEASE_DIR, BUILT_FROM_NAME);

if (publishing) {
  const builtFrom = builtCommit({
    dir: AGENT_RELEASE_DIR,
    command: 'npm run release:agent',
    kind: AGENT_RELEASE,
    head,
  });
  fail(dataCheckProblem(runbooksText(), AGENT_VERSION, AGENT_RELEASE));
  for (const file of files)
    if (!existsSync(file)) throw new Error(`${file} is missing: run \`npm run release:agent\` again.`);
  const step = publishStep(releaseState(releaseStateArgs(AGENT_RELEASE, AGENT_VERSION)), AGENT_RELEASE);
  if (typeof step === 'object') throw new Error(step.problem);
  if (step === 'create')
    ghRun(
      releaseCreateArgs({
        kind: AGENT_RELEASE,
        version: AGENT_VERSION,
        files,
        notes: agentReleaseNotes({ section: changes.section, appVersion, reason }),
        commit: builtFrom,
      }),
    );
  else ghRun(releaseUploadArgs(AGENT_RELEASE, AGENT_VERSION, files)); // a draft a stopped run left: its files again
  ghRun(releasePublishArgs(AGENT_RELEASE, AGENT_VERSION));
  fail(latestIsAppProblem(ghRead(githubLatestArgs())));
  console.log(
    `release:agent: ${releaseTag(AGENT_RELEASE, AGENT_VERSION)} published; GitHub's latest is still the app's.`,
  );
  if (links.website && !links.source)
    console.log(
      'release:agent: project-links.json names a website but no source, so no forward to the release can be written: the agent built from it checks for none ([AGENT-46]).',
    );
  if (links.website && links.source)
    console.log(
      `release:agent: next, the website's forward: in its public/_redirects, the /agent/latest.json line becomes\n  ${feedForwardLine(links.source, AGENT_VERSION)}\ncommitted and deployed; then npm run release:agent -- --check-feed.`,
    );
} else {
  const { gate, keys } = buildNeeds(process.argv.slice(2), process.env, homedir());
  console.log(
    `release:agent: ${AGENT_VERSION} of ${head.slice(0, 7)}, works with ${appTag} and later, ${gateWords(gate)}`,
  );
  rmSync(AGENT_RELEASE_DIR, { recursive: true, force: true }); // every target from this one commit, nothing left over
  await buildDownloads({
    targets: AGENT_TARGETS,
    out: AGENT_RELEASE_DIR,
    version: AGENT_VERSION,
    macSigning: (sqlite, zip) => macSigningSteps(sqlite, zip, keys),
    say: (line) => console.log(`release:agent: ${line}`),
  });
  writeFileSync(join(AGENT_RELEASE_DIR, FEED_NAME), feedText(AGENT_VERSION));
  if (reason?.trim()) writeFileSync(reasonFile, `${reason.trim()}\n`);
  writeFileSync(checkedAgainstFile, `${appVersion}\n`);
  writeFileSync(builtFromFile, `${head}\n`);
  console.log(
    `release:agent: built in ${AGENT_RELEASE_DIR}. Next: the data check (docs/runbooks.md, "Agent releases"), its record committed and pushed, then \`npm run release:agent -- --publish\`.`,
  );
}
