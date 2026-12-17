/**
 * ADR 253 decisions 2 and 3: what `npm run release:agent` needs and checks (`scripts/release-agent.ts` only wires it).
 * The agent's downloads, every target's from one commit in a folder of their own, published as the release
 * `agent-v<version>`, never GitHub's latest; refused for a commit that may write what the version every native app is on
 * can't read (the mark, ADR 254).
 */
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { AGENT_FEED_PATH, agentFeedTarget, FEED_NAME } from '../../packages/core/src/agent/update-notice';
import { formsCheckedArg } from './deploy-web';
import { MARK_SECTION, RUNBOOKS_PATH } from './runbook-records';
import { STORED_FORMS_CHECKED_FLAG } from './stored-forms';
import { feedVersion } from '../../packages/core/src/updates';
import type { PageAnswer } from './ask-page';
import { APP_DISPLAY_NAME } from '../../packages/core/src/app-info';
import { AGENT_TARGETS, archiveName } from './agent-package';
import { REPO_ROOT } from './paths';

/** Where `release:agent` builds a release's files, apart from `agent:package`'s `dist/agent`. */
export const AGENT_RELEASE_DIR = join(REPO_ROOT, 'dist/agent-release');

/** The agent's changelog, whose version's section is its release's notes. */
export const AGENT_CHANGELOG_PATH = 'apps/agent/CHANGELOG.md';

/** Where the build keeps the person's `--stored-forms-checked` reason, for `--publish`'s notes. */
export const STORED_FORMS_CHECKED_NAME = 'stored-forms-checked';

/** Where the build keeps the app version it was checked against (the mark's, ADR 254), for `--publish`'s notes. */
export const CHECKED_AGAINST_NAME = 'checked-against';

/** [AGENT-42] [AGENT-46] The files of an agent release of `version`: each target's download, `SHA256SUMS` and the feed. */
export const agentReleaseFiles = (version: string): string[] => [
  ...AGENT_TARGETS.map((t) => archiveName(version, t)),
  'SHA256SUMS',
  FEED_NAME,
];

/**
 * ADR 253 decision 3, ADR 254 decision 2: the app version the release is checked against: the build's, the mark's
 * (`marked`); publishing's, the one the build kept beside its files (`kept`), so its notes name what was checked.
 */
export function checkedAgainst(o: { publishing: boolean; kept: string | null; marked: string | null }): string {
  const version = o.publishing ? o.kept : o.marked;
  if (version !== null) return version;
  throw new Error(
    o.publishing
      ? `The build kept no app version it was checked against (${join(AGENT_RELEASE_DIR, CHECKED_AGAINST_NAME)}): build again (npm run release:agent).`
      : `No native app version is marked yet ("${MARK_SECTION}" in ${RUNBOOKS_PATH}): the agent is checked against the version every native app is on (ADR 254).`,
  );
}

/**
 * [AGENT-42] ADR 253 decision 3: the person's word that the stored forms were checked: given to the build, read as every
 * tool reads it (`formsCheckedArg`: given empty, refused), and kept for publishing (`kept`), which refuses it given again.
 */
export function formsReason(o: {
  publishing: boolean;
  argv: readonly string[];
  kept: string | null;
}): string | undefined {
  if (!o.publishing) return formsCheckedArg(o.argv) ?? undefined;
  if (o.argv.includes(STORED_FORMS_CHECKED_FLAG))
    throw new Error(
      `${STORED_FORMS_CHECKED_FLAG} is given to the build (npm run release:agent), which keeps it for --publish: build again with it.`,
    );
  return o.kept || undefined;
}

/** What the build kept beside the release's files under `name`, trimmed, or null when it kept nothing. */
export const keptText = (name: string): string | null => {
  const file = join(AGENT_RELEASE_DIR, name);
  return existsSync(file) ? readFileSync(file, 'utf8').trim() : null;
};

/**
 * [AGENT-42] The release's notes: the version's changelog section, the earliest app it works with (the release its stored
 * forms were checked against), and the person's reason when owners of stored forms changed.
 */
export function agentReleaseNotes(o: { section: string; appVersion: string; reason: string | undefined }): string {
  const works = `Works with ${APP_DISPLAY_NAME} ${o.appVersion} and later.`;
  const checked = o.reason?.trim() ? `\n\nStored forms checked against ${o.appVersion}: ${o.reason.trim()}` : '';
  return `${o.section}\n\n${works}${checked}`;
}

/**
 * [AGENT-46] The website's forward of the feed to the release of `version`: its line in the website's
 * `public/_redirects` (Cloudflare Pages' form: the path, where it goes, 302), which the person writes at each release.
 */
export const feedForwardLine = (source: string, version: string): string =>
  `${AGENT_FEED_PATH}   ${agentFeedTarget(source, version)}   302`;

/** How often, and how long, `--check-feed` asks (the website's deploy takes a minute or two). */
export const FEED_CHECK = { everyMs: 15_000, forMs: 10 * 60_000 } as const;

/** [AGENT-46] Why the feed's `address` doesn't yet answer `version`, in words that say what it answered; null when it does. */
export function feedCheckProblem(address: string, answer: PageAnswer, version: string): string | null {
  if ('error' in answer) return `${address} gave no answer: ${answer.error}.`;
  if (answer.status !== 200) return `${address} answered ${answer.status}.`;
  const named = feedVersion(answer.body);
  if (named === null) return `${address} answered something that isn't the agent's feed.`;
  return named === version ? null : `${address} still answers ${named}, not ${version}.`;
}
