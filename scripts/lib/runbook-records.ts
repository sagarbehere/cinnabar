/**
 * The records the person writes in docs/runbooks.md that the release tools read: each release's data check (ADR 219
 * decision 10, ADR 253), the mark of the version every native app is on (ADR 254 decision 2), and the commits whose
 * stored forms the person checked for a web deploy ahead of it (decision 3). One reader of each, so
 * a tool never words a record's form a second way.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { isNewerVersion, isVersion } from '../../packages/core/src/updates';
import { REPO_ROOT } from './paths';
import type { ReleaseKind } from './release-mac';

/** Where the records are kept. */
export const RUNBOOKS_PATH = 'docs/runbooks.md';

/** The runbooks' text, as the tools read the records from it. */
export const runbooksText = (): string => readFileSync(join(REPO_ROOT, RUNBOOKS_PATH), 'utf8');

/**
 * Decision 10: why `version` can't be published for want of the data check's record (a line
 * `- Mac <version> (build <n>): data check passed …`, which the person writes after installing the build over the
 * previous one and finding the same account), or null when it is recorded. `build` names the files checked, when a
 * release may be built again from a later commit (the Mac's, ADR 254: a resubmitted App Store build), so a check of
 * the earlier files never passes the later ones.
 */
export function dataCheckProblem(
  runbooks: string,
  version: string,
  kind: ReleaseKind,
  build: number | null,
): string | null {
  const record = `- ${kind.dataCheck.who} ${version}${build === null ? '' : ` (build ${build})`}: data check passed`;
  if (runbooks.split('\n').some((line) => line.startsWith(record))) return null;
  return `No data check is recorded for ${kind.title} ${version}: ${kind.dataCheck.how}, and add "${record} <date>, …" under "${kind.dataCheck.section}" in ${RUNBOOKS_PATH}.`;
}

/** ADR 254 decision 2: the runbooks' section that holds the mark. */
export const MARK_SECTION = 'Every app on';

/** ADR 254 decision 2: the version every native app is on, and the App Store's build of it (its commit count, ADR 235). */
export interface Mark {
  version: string;
  build: number;
}

/** A mark's line: `- Every native app on 0.11.0 (build 2758): <date>, <how it was seen>`. */
const MARK_LINE = /^- Every native app on (\S+) \(build (\d+)\):/;

/** The line the person writes for a mark, as `everyAppOn` reads it. */
export const markLine = (version: string, build: number | string, rest: string): string =>
  `- Every native app on ${version} (build ${build}): ${rest}`;

/**
 * ADR 254 decision 2: the newest mark in the runbooks (the highest version, whatever the lines' order), or null when
 * none is written. A line in the mark's form whose version isn't one is passed over: the record is hand-written.
 */
export function everyAppOn(runbooks: string): Mark | null {
  let newest: Mark | null = null;
  for (const line of runbooks.split('\n')) {
    const found = MARK_LINE.exec(line);
    if (!found || !isVersion(found[1]!)) continue;
    const mark = { version: found[1]!, build: Number(found[2]) };
    if (newest === null || isNewerVersion(mark.version, newest.version)) newest = mark;
  }
  return newest;
}

/** Where the person adds the mark, as a refusal says it. */
const WRITE_MARK = `once the App Store has it live, add "${markLine('<version>', '<its build>', '<date>, …')}" under "${MARK_SECTION}" in ${RUNBOOKS_PATH}`;

/**
 * ADR 254 decisions 1 and 2: why the Mac release of `version`, built from the commit whose count is `build`, can't be
 * published yet, or null: the mark names that version and that build, so the App Store's app and the Mac's are one
 * commit, which the release's tag then names.
 */
export function markProblem(mark: Mark | null, version: string, build: number): string | null {
  if (mark === null) return `No native app version is marked yet: ${WRITE_MARK}.`;
  if (isNewerVersion(version, mark.version))
    return `${version} isn't on every native app yet (the mark is ${mark.version}): ${WRITE_MARK}.`;
  if (mark.version !== version)
    return `The mark names ${mark.version}, newer than this release's ${version}: check the line under "${MARK_SECTION}" in ${RUNBOOKS_PATH}.`;
  if (mark.build !== build)
    return `The App Store's ${version} is build ${mark.build}, but the Mac's files were built from build ${build}: build the Mac release from the commit the App Store's build came from (ADR 254 decision 1).`;
  return null;
}

/** ADR 254 decision 3: a web deploy's stored forms checked through a commit, as the person records it. */
const CHECKED_LINE = /^- Stored forms checked through ([0-9a-f]{7,40}): \S/;

/** The line the person records when a deploy was given `--stored-forms-checked`. */
export const checkedLine = (commit: string, what: string): string =>
  `- Stored forms checked through ${commit}: ${what}`;

/** ADR 254 decision 3: the commits whose stored forms the person recorded as checked, in the file's order. */
export const formsCheckedThrough = (runbooks: string): string[] =>
  runbooks.split('\n').flatMap((line) => CHECKED_LINE.exec(line)?.[1] ?? []);
