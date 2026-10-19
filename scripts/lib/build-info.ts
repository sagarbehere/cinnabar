// [UI-82] The facts of a build, read from git when it is built (ADR 150); `apps/app/vite.config.ts` hands them to the app.
import type { BuildFacts } from '../../packages/core/src/app-info';
import { git } from './git';

/** The checked-out commit's date and short hash, and whether anything is uncommitted. */
export function buildFacts(cwd?: string): BuildFacts {
  const o = cwd ? { cwd } : {};
  return {
    date: git(['log', '-1', '--format=%cs'], o),
    hash: git(['rev-parse', '--short', 'HEAD'], o),
    modified: git(['status', '--porcelain'], o) !== '',
  };
}
