/**
 * ADR 253 decision 3, ADR 254 decision 3: what the commits since a release may write that the apps in people's hands
 * can't read, as the release tools judge it (`release:agent`, `deploy:web`). A new synced column is seen in the schema's
 * snapshot; a new value form in an existing column leaves no trace a script reads, so a change to an owner of stored
 * forms asks the person's reason (`--stored-forms-checked`).
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { changedPaths, fileAt } from './git';
import { isTestCode, REPO_ROOT } from './paths';

/** The synced schema as storage records it ([DATA-23]): its tables and columns at a commit. */
const SCHEMA_SNAPSHOT_PATH = 'packages/storage/src/schema.snapshot.json';

/** The flag that gives the person's reason, read by its name in every tool that asks it. */
export const STORED_FORMS_CHECKED_FLAG = '--stored-forms-checked';

/** A snapshot's synced `table.column`s; a local table's (`_…`) never syncs, so an older app never reads it. */
export function syncedColumns(snapshot: string): string[] {
  const tables = JSON.parse(snapshot) as Record<string, Record<string, string>>;
  return Object.entries(tables)
    .filter(([table]) => !table.startsWith('_'))
    .flatMap(([table, columns]) => Object.keys(columns).map((c) => `${table}.${c}`));
}

/**
 * Of the files changed (`changed`, with their text now), those that own a stored form: storage's schema, core's
 * repairs, and a module of core or filter exporting a write check (`…Problem`, `…Problems`), the same checks
 * `stored-readers.test.ts` pairs with their readers. Test code owns none.
 */
export function storedFormOwners(changed: readonly { path: string; text: string | null }[]): string[] {
  return changed
    .filter(({ path, text }) => {
      if (isTestCode(path)) return false;
      if (path === 'packages/storage/src/schema.ts' || path.startsWith('packages/core/src/repairs/')) return true;
      return (
        /^packages\/(core|filter)\/src\/.*\.ts$/.test(path) &&
        text !== null &&
        /export (async )?(function|const) \w+Problem(s)?\b/.test(text)
      );
    })
    .map((c) => c.path);
}

/**
 * What the commits to `head` may write that the release `tag` can't read: the synced columns it doesn't have, and the
 * owners of stored forms changed since `since` (the tag itself, or a later commit whose forms the person checked).
 */
export function storedFormsSince(o: { tag: string; since: string; head: string }): {
  newColumns: string[];
  owners: string[];
} {
  const before = fileAt(o.tag, SCHEMA_SNAPSHOT_PATH);
  if (before === null) throw new Error(`${o.tag} has no ${SCHEMA_SNAPSHOT_PATH}: judge its stored forms by hand.`);
  const known = syncedColumns(before);
  const newColumns = syncedColumns(readFileSync(join(REPO_ROOT, SCHEMA_SNAPSHOT_PATH), 'utf8')).filter(
    (c) => !known.includes(c),
  );
  const paths = changedPaths(o.since, o.head).map((c) => c.path);
  return { newColumns, owners: storedFormOwners(paths.map((path) => ({ path, text: fileAt(o.head, path) }))) };
}

/**
 * Why the commits can't go out against the release `tag`, or null. A synced column it doesn't have is refused outright
 * (an older app sets it aside unread, ADR 240 decision 4); a changed owner of stored forms needs the person's `reason`,
 * as `retry` says how to give it.
 */
export function storedFormsProblem(o: {
  tag: string;
  newColumns: readonly string[];
  owners: readonly string[];
  reason: string | undefined;
  retry: string;
}): string | null {
  if (o.newColumns.length)
    return `Synced columns ${o.tag} doesn't have: ${o.newColumns.join(', ')}. Release the native apps with them first (ADR 240 decision 4).`;
  if (o.owners.length && !o.reason?.trim())
    return `Since ${o.tag}, owners of stored forms changed (${o.owners.slice(0, 5).join(', ')}${o.owners.length > 5 ? ', …' : ''}): check that nothing is written that ${o.tag} can't read, then ${o.retry}.`;
  return null;
}
