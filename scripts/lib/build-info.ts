// [UI-82] The facts of a build, read when it is built (ADR 150); `apps/app/vite.config.ts` hands them to the app.
import type { BuildFacts } from '../../packages/core/src/app-info';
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
