// [UI-82] The facts of a build, read when it is built (ADR 150); `apps/app/vite.config.ts` hands them to the app.
import type { BuildFacts, ProjectLinks } from '../../packages/core/src/app-info';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { git } from './git';
import { LINKS_FILE, REPO_ROOT } from './download-files';

/**
 * The committed Xcode project, which a build rewrites (the team id, the bundle id, the build number, the export method
 * in ExportOptions.plist): put back whole after each, so no file of it keeps the team (ADR 207 decision 6). The tree was clean
 * before the build (`deployProblem`), so nothing else is lost; a build's facts don't count it as a change.
 */
export const BUILD_REWRITES = 'apps/app/src-tauri/gen/apple';

/**
 * The count of commits to HEAD (or `rev`): the build number, the same in Help → About and on TestFlight (ADR 235
 * decision 2).
 */
export const commitCount = (o: { cwd?: string; rev?: string } = {}): number =>
  Number(git(['rev-list', '--count', o.rev ?? 'HEAD'], o.cwd ? { cwd: o.cwd } : {}));

/**
 * `CINNABAR_VERSION`, when set, names the build (a packager's release); else the checked-out commit's count (the build
 * number, as `testflight.ts` counts it) and short hash, and whether anything is uncommitted but the Xcode project an iOS build rewrites as it starts (`BUILD_REWRITES`,
 * put back after it), so a build of a clean tree never reads as modified; else, outside a git checkout (an archive),
 * none. A build never fails for want of git.
 */
export function buildFacts(o: { env?: NodeJS.ProcessEnv; cwd?: string } = {}): BuildFacts {
  const name = (o.env ?? process.env).CINNABAR_VERSION?.trim();
  if (name) return { kind: 'named', name };
  const at = o.cwd ? { cwd: o.cwd } : {};
  if (git(['rev-parse', '--is-inside-work-tree'], { ...at, allowFail: true }) !== 'true') return { kind: 'unknown' };
  return {
    kind: 'commit',
    count: commitCount(at),
    hash: git(['rev-parse', '--short', 'HEAD'], at),
    modified: git(['status', '--porcelain', '--', ':(top)', `:(top,exclude)${BUILD_REWRITES}`], at) !== '',
  };
}

/** [UI-117] Each link and what its value must be. */
const LINK_KINDS = { source: 'https', website: 'https', support: 'email' } as const satisfies Record<
  keyof ProjectLinks,
  'https' | 'email'
>;

/** Whether `value` is an `https:` address with a host, or an email address, as `kind` asks. */
function linkProblem(value: string, kind: 'https' | 'email'): string | null {
  if (kind === 'email') return /^[^\s@:/]+@[^\s@:/]+\.[^\s@:/]+$/.test(value) ? null : 'not an email address';
  const url = URL.parse(value);
  return url?.protocol === 'https:' && url.hostname !== '' ? null : 'not an https: address';
}

/**
 * [UI-117] ADR 235 decision 5 (amended): the project's links from `LINKS_FILE`'s text, each trimmed; one left out or
 * blank is none (About leaves its row out). A fork edits the file. One that isn't what it names, a key the file doesn't
 * know (a typo) or a file that isn't JSON fails the build, rather than ship a broken row or silently drop one.
 */
export function projectLinks(text: string = readFileSync(join(REPO_ROOT, LINKS_FILE), 'utf8')): ProjectLinks {
  const read: unknown = JSON.parse(text);
  if (typeof read !== 'object' || read === null || Array.isArray(read))
    throw new Error(`${LINKS_FILE} isn't an object`);
  const fields = read as Record<string, unknown>;
  const unknownKeys = Object.keys(fields).filter((k) => !(k in LINK_KINDS));
  if (unknownKeys.length > 0) throw new Error(`${LINKS_FILE} has keys it doesn't know: ${unknownKeys.join(', ')}`);
  const link = (key: keyof ProjectLinks): string | null => {
    const raw = fields[key];
    if (raw === undefined) return null;
    if (typeof raw !== 'string') throw new Error(`${LINKS_FILE}'s ${key} isn't text`);
    const value = raw.trim();
    if (!value) return null;
    const problem = linkProblem(value, LINK_KINDS[key]);
    if (problem) throw new Error(`${LINKS_FILE}'s ${key} is ${problem}: ${value}`);
    return value;
  };
  return { source: link('source'), website: link('website'), support: link('support') };
}
