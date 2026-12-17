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
import { agentFeedAddress, FEED_NAME } from '../packages/core/src/agent/update-notice';
import { feedText } from '../packages/core/src/updates';
import { AGENT_TARGETS, buildDownloads, macSigningSteps } from './lib/agent-package';
import { projectLinks } from './lib/build-info';
import { askPage } from './lib/ask-page';
import { deployProblem, deployState, gateWords } from './lib/deploy-web';
import { ghRead, ghRun, releaseState } from './lib/gh';
import { commitExists, git } from './lib/git';
import {
  GIT_READERS,
  markTagProblem,
  STORED_FORMS_CHECKED_FLAG,
  storedFormsProblem,
  storedFormsSince,
} from './lib/stored-forms';
import { REPO_ROOT } from './lib/paths';
import { dataCheckProblem, everyAppOn, runbooksText } from './lib/runbook-records';
import {
  AGENT_CHANGELOG_PATH,
  AGENT_RELEASE_DIR,
  agentReleaseFiles,
  agentReleaseNotes,
  CHECKED_AGAINST_NAME,
  checkedAgainst,
  FEED_CHECK,
  feedCheckProblem,
  feedForwardLine,
  formsReason,
  keptText,
  STORED_FORMS_CHECKED_NAME,
} from './lib/release-agent';
import {
  AGENT_RELEASE,
  APP_RELEASE,
  BUILT_FROM_NAME,
  buildNeeds,
  builtCommit,
  failOn,
  latestTagArgs,
  latestTagOf,
  publishRelease,
  releaseTag,
  releaseTags,
  versionChanges,
  versionProblem,
} from './lib/release-mac';

const links = projectLinks();

if (process.argv.includes('--check-feed')) {
  if (!links.website) throw new Error('project-links.json names no website: there is no feed to check ([AGENT-46]).');
  const address = agentFeedAddress(links.website);
  const until = Date.now() + FEED_CHECK.forMs;
  for (;;) {
    const problem = feedCheckProblem(address, await askPage(address), AGENT_VERSION);
    if (problem === null) break;
    if (Date.now() >= until) throw new Error(`${problem} Is the website's forward written and deployed?`);
    console.log(`release:agent: ${problem} Asking again in ${FEED_CHECK.everyMs / 1000} s.`);
    await wait(FEED_CHECK.everyMs);
  }
  console.log(`release:agent: ${address} answers ${AGENT_VERSION}: the release is done.`);
  process.exit(0);
}

failOn(deployProblem(deployState(), 'the agent'));
const releases = ghRead(latestTagArgs());
failOn(versionProblem(AGENT_VERSION, latestTagOf(releases, AGENT_RELEASE), AGENT_RELEASE));
const changes = versionChanges(
  readFileSync(join(REPO_ROOT, AGENT_CHANGELOG_PATH), 'utf8'),
  AGENT_VERSION,
  AGENT_CHANGELOG_PATH,
);
if ('problem' in changes) throw new Error(changes.problem);

// ADR 253 decision 3, ADR 254 decision 2: what this commit may write, against the version every native app is on, as
// the build found it (kept beside its files, so --publish's notes name what was checked)
const publishing = process.argv.includes('--publish');
const appVersion = checkedAgainst({
  publishing,
  kept: keptText(CHECKED_AGAINST_NAME),
  marked: everyAppOn(runbooksText())?.version ?? null,
});
const appTag = releaseTag(APP_RELEASE, appVersion);
failOn(markTagProblem(appTag, { inClone: commitExists(appTag), onGitHub: releaseTags(releases).includes(appTag) }));
const head = git(['rev-parse', 'HEAD']);
const { newColumns, owners } = storedFormsSince({ tag: appTag, since: appTag, head }, GIT_READERS);
const reason = formsReason({ publishing, argv: process.argv, kept: keptText(STORED_FORMS_CHECKED_NAME) });
failOn(
  storedFormsProblem({
    tag: appTag,
    newColumns,
    owners,
    reason,
    retry: `build with ${STORED_FORMS_CHECKED_FLAG} "<what you checked>" (npm run release:agent, which keeps it for --publish)`,
  }),
);

const files = agentReleaseFiles(AGENT_VERSION).map((f) => join(AGENT_RELEASE_DIR, f));

if (publishing) {
  const builtFrom = builtCommit({
    dir: AGENT_RELEASE_DIR,
    command: 'npm run release:agent',
    kind: AGENT_RELEASE,
    head,
  });
  failOn(dataCheckProblem(runbooksText(), AGENT_VERSION, AGENT_RELEASE, null));
  for (const file of files)
    if (!existsSync(file)) throw new Error(`${file} is missing: run \`npm run release:agent\` again.`);
  publishRelease(
    {
      kind: AGENT_RELEASE,
      version: AGENT_VERSION,
      files,
      notes: () => agentReleaseNotes({ section: changes.section, appVersion, reason }),
      commit: builtFrom,
    },
    { read: ghRead, run: ghRun, state: releaseState },
  );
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
    macSigning: (signed) => macSigningSteps(signed, keys),
    say: (line) => console.log(`release:agent: ${line}`),
  });
  writeFileSync(join(AGENT_RELEASE_DIR, FEED_NAME), feedText(AGENT_VERSION)); // one of agentReleaseFiles, beside the downloads
  if (reason) writeFileSync(join(AGENT_RELEASE_DIR, STORED_FORMS_CHECKED_NAME), `${reason}\n`);
  writeFileSync(join(AGENT_RELEASE_DIR, CHECKED_AGAINST_NAME), `${appVersion}\n`);
  writeFileSync(join(AGENT_RELEASE_DIR, BUILT_FROM_NAME), `${head}\n`);
  console.log(
    `release:agent: built in ${AGENT_RELEASE_DIR}. Next: the data check (docs/runbooks.md, "Agent releases"), its record committed and pushed, then \`npm run release:agent -- --publish\`.`,
  );
}
