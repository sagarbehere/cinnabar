// ADR 046 decision 6: spec IDs whose only tests are end-to-end. ADR 115: the ones a change takes off
// that list, compared against HEAD, with the tests that now cite each, so the author reads each test
// against its rule before the ratchet lowers the count. Pure: file and git access live in collect.ts.
import type { Change } from '../lib/git';
import { E2E_DIR } from '../lib/paths';
import { specIdsIn } from '../lib/spec-ids';
import { collectTestRefs, parseSpecIds, testTitles, type SourceFile } from '../spec-check/lib';

const E2E = `${E2E_DIR}/`;

/** The spec files and the test files of one tree (the working tree, or HEAD). */
export interface SpecTree {
  spec: SourceFile[];
  tests: SourceFile[];
}

export interface SpecIdAt {
  id: string;
  /** The spec file that defines it. */
  file: string;
}

/** The IDs whose every citing test is under `tests/e2e/` (an ID no test cites isn't on the list). */
export function e2eOnlyIds(tree: SpecTree): SpecIdAt[] {
  const errors: string[] = [];
  const ids = parseSpecIds(tree.spec, errors);
  if (errors.length)
    throw new Error(`arch:check: the spec doesn't parse (run npm run spec:check): ${errors.join('; ')}`);
  const refs = collectTestRefs(tree.tests);
  return ids
    .filter((id) => {
      const where = refs.get(id.id) ?? [];
      return where.length > 0 && where.every((f) => f.startsWith(E2E));
    })
    .map(({ id, file }) => ({ id, file }));
}

export interface LeftE2eOnly extends SpecIdAt {
  /** The tests outside `tests/e2e/` that cite it now: file and title. */
  tests: { file: string; title: string }[];
}

/** ADR 115 decision 1: the IDs e2e-only in `head` and not in `now`, each with the tests that cite it in `now`. */
export function leftE2eOnly(head: SpecTree, now: SpecTree): LeftE2eOnly[] {
  const still = new Set(e2eOnlyIds(now).map((i) => i.id));
  return e2eOnlyIds(head)
    .filter((i) => !still.has(i.id))
    .map((i) => ({ ...i, tests: citing(i.id, now.tests) }));
}

function citing(id: string, tests: readonly SourceFile[]): { file: string; title: string }[] {
  return tests
    .filter((f) => !f.path.startsWith(E2E))
    .flatMap((f) =>
      testTitles(f.content)
        .filter((title) => specIdsIn(title).includes(id))
        .map((title) => ({ file: f.path, title })),
    );
}

/**
 * The spec IDs whose only tests are end-to-end, named on one line by spec file (a count in the baseline says how many,
 * not which); nothing when there are none.
 */
export function describeE2eOnly(ids: readonly SpecIdAt[]): string[] {
  if (!ids.length) return [];
  const files = [...new Set(ids.map((i) => i.file))].sort();
  const named = files.map(
    (f) =>
      `${f}: ${ids
        .filter((i) => i.file === f)
        .map((i) => `[${i.id}]`)
        .join(' ')}`,
  );
  return [
    `arch:check: ${ids.length} spec ID(s) tested only end to end (each wants a test at its layer): ${named.join('; ')}`,
  ];
}

/** What the ratchet and a below-baseline `arch:check` print (ADR 115 decisions 1–2); nothing when no ID left. */
export function describeLeft(left: readonly LeftE2eOnly[]): string[] {
  if (!left.length) return [];
  const lines = left.flatMap((l) => [
    `arch:check: [${l.id}] (${l.file}) is no longer e2e-only; ${l.tests.length ? 'the tests outside tests/e2e/ that cite it:' : 'no test outside tests/e2e/ cites it (its last e2e test went, or the ID did)'}`,
    ...l.tests.map((t) => `  ${t.file}: “${t.title}”`),
  ]);
  return [
    ...lines,
    'arch:check: read each test against its rule before committing: a test named with an ID it doesn’t test must not take the ID off the list (ADR 115).',
  ];
}

/**
 * ADR 115 decision 3: HEAD's files that `matches` takes, from the working tree's (`now`) with each changed
 * file read as HEAD has it (`atHead`): changed ones replaced, added ones left out, deleted ones put back.
 */
export function filesAtHead(
  now: readonly SourceFile[],
  changes: readonly Change[],
  atHead: (path: string) => string,
  matches: (path: string) => boolean,
): SourceFile[] {
  const files = new Map(now.map((f) => [f.path, f.content]));
  for (const c of changes) {
    if (!matches(c.path)) continue;
    if (c.status === 'A') files.delete(c.path);
    else if (c.status === 'M' || c.status === 'T' || c.status === 'D' || c.status === 'U')
      files.set(c.path, atHead(c.path));
    else
      throw new Error(
        `arch:check: \`git diff --name-status\` gave ${c.status} for ${c.path}, which ADR 115's comparison doesn't read`,
      );
  }
  return [...files].map(([path, content]) => ({ path, content })).sort((a, b) => (a.path < b.path ? -1 : 1));
}
