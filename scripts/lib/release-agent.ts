/**
 * ADR 253 decisions 2 and 3: what `npm run release:agent` needs and checks (`scripts/release-agent.ts` only wires it).
 * The agent's downloads, every target's from one commit in a folder of their own, published as the release
 * `agent-v<version>`, never GitHub's latest; refused for a commit that may write what the latest app release can't read.
 */
import { join } from 'node:path';
import { APP_DISPLAY_NAME } from '../../packages/core/src/app-info';
import { AGENT_TARGETS, archiveName } from './agent-package';
import { REPO_ROOT } from './paths';

/** Where `release:agent` builds a release's files, apart from `agent:package`'s `dist/agent`. */
export const AGENT_RELEASE_DIR = join(REPO_ROOT, 'dist/agent-release');

/** The agent's changelog, whose version's section is its release's notes. */
export const AGENT_CHANGELOG_PATH = 'apps/agent/CHANGELOG.md';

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
      if (/\.(test|spec)\.ts$/.test(path) || path.startsWith('tests/')) return false;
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
    return `Since ${o.appTag}, owners of stored forms changed (${o.owners.slice(0, 5).join(', ')}${o.owners.length > 5 ? ', …' : ''}): check that the agent writes nothing ${o.appTag} can't read, then give --stored-forms-checked "<what you checked>".`;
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
 * [AGENT-42] Why `version` can't be published for want of its data check (the agent updated over a joined install,
 * finding the same account) recorded in docs/runbooks.md as `- Agent <version>: data check passed …`, or null.
 */
export function agentDataCheckProblem(runbooks: string, version: string): string | null {
  const record = `- Agent ${version}: data check passed`;
  if (runbooks.split('\n').some((line) => line.startsWith(record))) return null;
  return `No data check is recorded for the agent ${version}: update a joined install to this build, find the same account, and add "${record} <date>, …" under "Agent releases" in docs/runbooks.md.`;
}
