// ADR 205: what `verify:fast` runs for a change. No end-to-end test, phone test or snapshot runs here: those run in the
// full run, which a deploy needs (ADR 202, ADR 205). Pure: the caller gathers the paths (see gather.ts).
import { docsOnly } from '../lib/paths';
import { DOCS_CHECKS, SPEC_STEPS } from './analysis';

export interface FastPlan {
  /** 'docs': only docs changed, so only their checks run; 'code': the checks and every unit test (`verify:quick`). */
  mode: 'docs' | 'code';
  /** The npm scripts it runs, in order. */
  steps: string[];
  reasons: string[];
}

/**
 * [ADR 048, Q23; ADR 205] The plan for the paths still to test (changed since HEAD, less those whose content a pass on
 * this HEAD already tested, ADR 122): only docs, their checks (with docs/spec, the unit tests too, since a unit test
 * reads the spec's examples); anything else, or nothing at all, `verify:quick`.
 */
export function fastPlan(paths: readonly string[]): FastPlan {
  const docs = docsOnly(paths);
  if (docs === 'spec')
    return {
      mode: 'docs',
      steps: [...DOCS_CHECKS, ...SPEC_STEPS],
      reasons: ['only docs changed, docs/spec among them: the unit tests too'],
    };
  if (docs === 'docs') return { mode: 'docs', steps: [...DOCS_CHECKS], reasons: ['only docs changed'] };
  return {
    mode: 'code',
    steps: ['verify:quick'],
    reasons: [paths.length ? `${paths.length} changed file(s) beyond docs` : 'no changed file to plan from'],
  };
}

/**
 * [ADR 122, ADR 205] The paths a pass must still test: with an earlier pass of `verify:quick` on this HEAD, every path whose
 * content differs from the tree it passed (`differing`), whatever HEAD holds (a file put back to HEAD's content, or a new
 * file deleted, differs from what passed: review F1 of c9eba67); every other file is byte for byte what passed. With
 * none, every path changed since HEAD.
 */
export const stillToTest = (sinceHead: readonly string[], differing: readonly string[] | null): string[] => [
  ...(differing ?? sinceHead),
];
