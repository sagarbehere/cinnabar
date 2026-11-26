import picomatch from 'picomatch';
import { describe, expect, it } from 'vitest';
import { describeE2eOnly, describeLeft, e2eOnlyIds, filesAtHead, leftE2eOnly, type SpecTree } from './e2e-only';

const spec = (ids: string[]) => ({
  path: 'docs/spec/ui.md',
  content: `---\nareas: [UI]\nphase: 2\n---\n\n${ids.map((id) => `- **[${id}]** A rule.`).join('\n')}\n`,
});
const file = (path: string, ...titles: string[]) => ({
  path,
  content: titles.map((t) => `it('${t}', () => {});`).join('\n'),
});

describe('ADR 115: the spec IDs a change takes off the e2e-only list', () => {
  const head: SpecTree = {
    spec: [spec(['UI-01', 'UI-02', 'UI-03', 'UI-04'])],
    tests: [
      file('tests/e2e/a.spec.ts', '[UI-01] drawn', '[UI-02] drawn', '[UI-04] drawn'),
      file('packages/ui/src/logic/b.test.ts', '[UI-03] computed'),
    ],
  };

  it('an ID is e2e-only when every test that cites it is under tests/e2e/; one no test cites is not', () => {
    expect(e2eOnlyIds(head)).toEqual([
      { id: 'UI-01', file: 'docs/spec/ui.md' },
      { id: 'UI-02', file: 'docs/spec/ui.md' },
      { id: 'UI-04', file: 'docs/spec/ui.md' },
    ]);
  });

  it('catches a unit test renamed to cite an e2e-only ID, naming its file and title', () => {
    const now = {
      ...head,
      tests: [
        head.tests[0]!,
        file('packages/ui/src/logic/b.test.ts', '[UI-03] computed', '[UI-01] [UI-03] computed too'),
      ],
    };
    expect(leftE2eOnly(head, now)).toEqual([
      {
        id: 'UI-01',
        file: 'docs/spec/ui.md',
        tests: [{ file: 'packages/ui/src/logic/b.test.ts', title: '[UI-01] [UI-03] computed too' }],
      },
    ]);
  });

  it('lets through a change that leaves the list as it was: a new e2e test, a unit test of an ID already off it', () => {
    const now = {
      ...head,
      tests: [
        file('tests/e2e/a.spec.ts', '[UI-01] drawn', '[UI-02] drawn', '[UI-02] again', '[UI-04] drawn'),
        file('packages/ui/src/logic/b.test.ts', '[UI-03] computed', '[UI-03] more'),
      ],
    };
    expect(leftE2eOnly(head, now)).toEqual([]);
    expect(describeLeft([])).toEqual([]);
  });

  it('an ID that leaves because its e2e test or the ID itself went is listed with no tests; it says so', () => {
    const now = {
      spec: [spec(['UI-01', 'UI-02', 'UI-03'])],
      tests: [file('tests/e2e/a.spec.ts', '[UI-01] drawn'), head.tests[1]!],
    };
    const left = leftE2eOnly(head, now);
    expect(left).toEqual([
      { id: 'UI-02', file: 'docs/spec/ui.md', tests: [] },
      { id: 'UI-04', file: 'docs/spec/ui.md', tests: [] },
    ]);
    expect(describeLeft(left.slice(0, 1))[0]).toBe(
      'arch:check: [UI-02] (docs/spec/ui.md) is no longer e2e-only; no test outside tests/e2e/ cites it (its last e2e test went, or the ID did)',
    );
  });

  it('prints each ID with its spec file, each citing test, and the line asking to read them', () => {
    expect(
      describeLeft([
        {
          id: 'UI-01',
          file: 'docs/spec/ui.md',
          tests: [{ file: 'packages/ui/src/logic/b.test.ts', title: '[UI-01] computed' }],
        },
      ]),
    ).toEqual([
      'arch:check: [UI-01] (docs/spec/ui.md) is no longer e2e-only; the tests outside tests/e2e/ that cite it:',
      '  packages/ui/src/logic/b.test.ts: “[UI-01] computed”',
      'arch:check: read each test against its rule before committing: a test named with an ID it doesn’t test must not take the ID off the list (ADR 115).',
    ]);
  });

  it('reads HEAD from the working tree: a changed file (content, type, or unmerged) as HEAD has it, an added one left out, a deleted one put back; other paths ignored', () => {
    const now = [
      { path: 'docs/spec/ui.md', content: 'now' },
      { path: 'tests/e2e/new.spec.ts', content: 'new' },
      { path: 'tests/e2e/same.spec.ts', content: 'same' },
      { path: 'tests/e2e/link.spec.ts', content: 'now' },
      { path: 'tests/e2e/merge.spec.ts', content: 'now' },
    ];
    const atHead = (path: string) => `head:${path}`;
    const changes = [
      { status: 'M', path: 'docs/spec/ui.md' },
      { status: 'A', path: 'tests/e2e/new.spec.ts' },
      { status: 'D', path: 'packages/core/src/gone.test.ts' },
      { status: 'M', path: 'scripts/x.ts' },
      { status: 'D', path: 'README.md' },
      { status: 'T', path: 'tests/e2e/link.spec.ts' },
      { status: 'U', path: 'tests/e2e/merge.spec.ts' },
    ];
    expect(
      filesAtHead(
        now,
        changes,
        atHead,
        picomatch(['docs/spec/*.md', 'packages/*/src/**/*.test.ts', 'tests/**/*.{test,spec}.ts']),
      ),
    ).toEqual([
      { path: 'docs/spec/ui.md', content: 'head:docs/spec/ui.md' },
      { path: 'packages/core/src/gone.test.ts', content: 'head:packages/core/src/gone.test.ts' },
      { path: 'tests/e2e/link.spec.ts', content: 'head:tests/e2e/link.spec.ts' },
      { path: 'tests/e2e/merge.spec.ts', content: 'head:tests/e2e/merge.spec.ts' },
      { path: 'tests/e2e/same.spec.ts', content: 'same' },
    ]);
  });

  it('a status it doesn’t read throws rather than be dropped', () => {
    expect(() =>
      filesAtHead([], [{ status: 'X', path: 'docs/spec/ui.md' }], () => '', picomatch(['docs/spec/*.md'])),
    ).toThrow(/gave X for docs\/spec\/ui.md/);
  });

  it('names the e2e-only IDs on one line by spec file, so the count is readable; nothing when there are none', () => {
    expect(describeE2eOnly([])).toEqual([]);
    expect(
      describeE2eOnly([
        { id: 'UI-03', file: 'docs/spec/ui.md' },
        { id: 'CMD-07', file: 'docs/spec/commands.md' },
        { id: 'UI-06', file: 'docs/spec/ui.md' },
      ]),
    ).toEqual([
      'arch:check: 3 spec ID(s) tested only end to end (each wants a test at its layer): docs/spec/commands.md: [CMD-07]; docs/spec/ui.md: [UI-03] [UI-06]',
    ]);
  });
});
