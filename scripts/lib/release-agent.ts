/**
 * ADR 253 decisions 2 and 3: what `npm run release:agent` needs and checks (`scripts/release-agent.ts` only wires it).
 * The agent's downloads, every target's from one commit in a folder of their own, published as the release
 * `agent-v<version>`, never GitHub's latest; refused for a commit that may write what the latest app release can't read.
 */
import { join } from 'node:path';
import { AGENT_FEED_PATH, agentFeedTarget, feedVersion } from '../../packages/core/src/agent/update-notice';
import { APP_DISPLAY_NAME } from '../../packages/core/src/app-info';
import { AGENT_TARGETS, archiveName } from './agent-package';
import { isTestCode, REPO_ROOT } from './paths';

/** Where `release:agent` builds a release's files, apart from `agent:package`'s `dist/agent`. */
export const AGENT_RELEASE_DIR = join(REPO_ROOT, 'dist/agent-release');

/** The agent's changelog, whose version's section is its release's notes. */
export const AGENT_CHANGELOG_PATH = 'apps/agent/CHANGELOG.md';

/** Where the build keeps the person's `--stored-forms-checked` reason, for `--publish`'s notes. */
export const STORED_FORMS_CHECKED_NAME = 'stored-forms-checked';

/** Where the build keeps the app version it was checked against (the mark's, ADR 254), for `--publish`'s notes. */
export const CHECKED_AGAINST_NAME = 'checked-against';

/**
 * ADR 254 decisions 1 and 2: why the marked app version's tag `tag` can't be diffed against, or null: it is in this clone.
 * A tag GitHub doesn't list either is a Mac release not yet published (the mark is written when the App Store has the
 * version live, the Mac's publishing next); one GitHub lists is missing only here.
 */
export function appTagProblem(tag: string, o: { inClone: boolean; onGitHub: boolean }): string | null {
  if (o.inClone) return null;
  return o.onGitHub
    ? `${tag} isn't in this clone: git fetch --tags, then run again.`
    : `${tag} isn't published yet: publish the Mac release first (npm run release:mac -- --publish; ADR 254 decision 1).`;
}

/** The synced schema as storage records it ([DATA-23]): its tables and columns at a commit. */
export const SCHEMA_SNAPSHOT_PATH = 'packages/storage/src/schema.snapshot.json';

/** The files of an agent release of `version`: each target's download and `SHA256SUMS` (the feed is written beside them). */
export const agentReleaseFiles = (version: string): string[] => [
  ...AGENT_TARGETS.map((t) => archiveName(version, t)),
  'SHA256SUMS',
];

/** A snapshot's synced `table.column`s; a local table's (`_…`) never syncs, so an older app never reads it. */
export function syncedColumns(snapshot: string): string[] {
  const tables = JSON.parse(snapshot) as Record<string, Record<string, string>>;
  return Object.entries(tables)
    .filter(([table]) => !table.startsWith('_'))
    .flatMap(([table, columns]) => Object.keys(columns).map((c) => `${table}.${c}`));
}

/**
 * ADR 253 decision 3: of the files changed since the app's release (`changed`, with their text now), those that own a
 * stored form: storage's schema, core's repairs, and a module of core or filter exporting a write check (`…Problem`,
 * `…Problems`), the same checks `stored-readers.test.ts` pairs with their readers. Test code owns none.
 */
export function storedFormOwners(changed: readonly { path: string; text: string | null }[]): string[] {
  return changed
    .filter(({ path, text }) => {
      if (isTestCode(path)) return false;
      if (path === 'packages/storage/src/schema.ts' || path.startsWith('packages/core/src/repairs/')) return true;
      return (
        /^packages\/(core|filter)\/src\/.*\.ts$/.test(path) &&
        text !== null &&
        /export (async )?(function|const) \w+Problems?\b/.test(text)
      );
    })
    .map((c) => c.path);
}

/**
 * ADR 253 decision 3: why the agent can't be released from this commit against the app release `appTag`, or null. A
 * synced column the app doesn't have is refused outright (an older app sets it aside unread); a change to an owner of
 * stored forms needs the person's reason (`--stored-forms-checked`), as a new value form leaves no trace a script reads.
 */
export function storedFormsProblem(o: {
  appTag: string;
  newColumns: readonly string[];
  owners: readonly string[];
  reason: string | undefined;
}): string | null {
  if (o.newColumns.length)
    return `Synced columns the app's ${o.appTag} doesn't have: ${o.newColumns.join(', ')}. Release the app with them first (ADR 240 decision 4).`;
  if (o.owners.length && !o.reason?.trim())
    return `Since ${o.appTag}, owners of stored forms changed (${o.owners.slice(0, 5).join(', ')}${o.owners.length > 5 ? ', …' : ''}): check that the agent writes nothing ${o.appTag} can't read, then build with --stored-forms-checked "<what you checked>" (npm run release:agent, which keeps it for --publish).`;
  return null;
}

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

/** How often, and how long, `--check-feed` asks (the website's deploy takes a minute or two), and how long one request may take. */
export const FEED_CHECK = { everyMs: 15_000, forMs: 10 * 60_000, timeoutMs: 10_000 } as const;

/** What the feed's address answered: its status and text, or why there was no answer. */
export type FeedAnswer = { status: number; text: string } | { error: string };

/** [AGENT-46] Why the feed's `address` doesn't yet answer `version`, in words that say what it answered; null when it does. */
export function feedCheckProblem(address: string, answer: FeedAnswer, version: string): string | null {
  if ('error' in answer) return `${address} gave no answer: ${answer.error}.`;
  if (answer.status !== 200) return `${address} answered ${answer.status}.`;
  const named = feedVersion(answer.text);
  if (named === null) return `${address} answered something that isn't the agent's feed.`;
  return named === version ? null : `${address} still answers ${named}, not ${version}.`;
}
