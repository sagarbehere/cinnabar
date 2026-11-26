// [UI-82] The facts of a build, read when it is built (ADR 150); `apps/app/vite.config.ts` hands them to the app.
import type { BuildFacts, ProjectLinks } from '../../packages/core/src/app-info';
import { git } from './git';
import { BUILD_REWRITES } from './testflight';

/** The count of commits to HEAD: the build number, the same in Help → About and on TestFlight (ADR 235 decision 2). */
export const commitCount = (o: { cwd?: string } = {}): number =>
  Number(git(['rev-list', '--count', 'HEAD'], o.cwd ? { cwd: o.cwd } : {}));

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

/** [UI-117] ADR 235 decision 5: each link's build setting, and what its value must be. */
const LINK_SETTINGS = {
  source: { name: 'CINNABAR_SOURCE_URL', kind: 'https' },
  website: { name: 'CINNABAR_WEBSITE_URL', kind: 'https' },
  support: { name: 'CINNABAR_SUPPORT_EMAIL', kind: 'email' },
} as const satisfies Record<keyof ProjectLinks, { name: string; kind: 'https' | 'email' }>;

/** Whether `value` is an `https:` address with a host, or an email address, as `kind` asks. */
function linkProblem(value: string, kind: 'https' | 'email'): string | null {
  if (kind === 'email') return /^[^\s@:/]+@[^\s@:/]+\.[^\s@:/]+$/.test(value) ? null : 'not an email address';
  const url = URL.parse(value);
  return url?.protocol === 'https:' && url.hostname !== '' ? null : 'not an https: address';
}

/**
 * [UI-117] ADR 235 decision 5: the project's links from the build's settings, trimmed; one unset or blank is none, and
 * one that isn't what it names fails the build, as a bad `CINNABAR_BUNDLE_ID` does, rather than ship a broken row.
 */
export function projectLinks(env: NodeJS.ProcessEnv = process.env): ProjectLinks {
  const read = (key: keyof ProjectLinks): string | null => {
    const { name, kind } = LINK_SETTINGS[key];
    const value = env[name]?.trim();
    if (!value) return null;
    const problem = linkProblem(value, kind);
    if (problem) throw new Error(`${name} is ${problem}: ${value}`);
    return value;
  };
  return { source: read('source'), website: read('website'), support: read('support') };
}
