import { describe, expect, it } from 'vitest';
import { checkCommits, checkDiff, checkSpec, diffMode, type SourceFile } from './lib';

// IDs are assembled at runtime so this file never looks like a test covering real spec IDs.
const id = (area: string, n: number) => `[${area}-${String(n).padStart(2, '0')}]`;
const def = (area: string, n: number, rest = 'a rule') => `- **${id(area, n)}** ${rest}`;

function spec(body: string, areas = '[DROP]', phase = 1): SourceFile {
  return { path: 'docs/spec/views.md', content: `---\nareas: ${areas}\nphase: ${phase}\n---\n# Views\n\n${body}\n` };
}
const rawTest = (content: string): SourceFile => ({ path: 'packages/core/src/x.test.ts', content });
/** A test file with one test whose title is `title`. */
const test = (title: string) => rawTest(`it('${title}', () => {});`);

describe('checkSpec', () => {
  it('passes when every due ID has a test', () => {
    const r = checkSpec([spec(def('DROP', 1))], [test(`${id('DROP', 1)} works`)], 1);
    expect(r.errors).toEqual([]);
  });

  it('fails when an ID from an earlier phase has no test', () => {
    const r = checkSpec([spec(def('DROP', 1))], [], 2);
    expect(r.errors[0]).toMatch(/DROP-01 \(phase 1\) has no test/);
  });

  it('counts current-phase IDs without tests as to-do, not errors', () => {
    const r = checkSpec([spec(def('DROP', 1))], [], 1);
    expect(r.errors).toEqual([]);
    expect(r.info[0]).toMatch(/1 still to test in phase 1/);
  });

  it('requires current-phase tests in the phase exit check', () => {
    const r = checkSpec([spec(def('DROP', 1))], [], 1, { strictCurrent: true });
    expect(r.errors[0]).toMatch(/DROP-01 \(phase 1\) has no test/);
  });

  it('defers IDs scheduled for a later phase', () => {
    const r = checkSpec([spec(def('DROP', 1), '[DROP]', 3)], [], 1);
    expect(r.errors).toEqual([]);
    expect(r.info[0]).toMatch(/1 scheduled later/);
  });

  it('honours an inline (phase N) override', () => {
    const r = checkSpec([spec(def('DROP', 1, 'later rule (phase 4)'))], [], 2);
    expect(r.errors).toEqual([]);
  });

  it('exempts (manual: ...) IDs but requires a description', () => {
    expect(checkSpec([spec(def('DROP', 1, 'looks calm (manual: compare to mock)'))], [], 2).errors).toEqual([]);
    expect(checkSpec([spec(def('DROP', 1, 'looks calm (manual: )'))], [], 1).errors[0]).toMatch(/does not say how/);
  });

  it('recognises IDs in the first cell of a table row', () => {
    const r = checkSpec([spec(`| ID | case |\n|---|---|\n| **${id('DROP', 1)}** | eq |`)], [], 2);
    expect(r.errors[0]).toMatch(/DROP-01/);
  });

  it('fails on tests that reference unknown IDs', () => {
    const r = checkSpec([spec(def('DROP', 1))], [test(`${id('DROP', 1)} ${id('DROP', 9)}`)], 1);
    expect(r.errors).toEqual([expect.stringMatching(/unknown spec ID DROP-09/)]);
  });

  it('only counts IDs named in test titles, not in a suite’s title or a comment; an unknown ID in a suite’s title fails', () => {
    const commentOnly = rawTest(`// covers ${id('DROP', 1)}\nit('something else', () => {});`);
    expect(checkSpec([spec(def('DROP', 1))], [commentOnly], 2).errors[0]).toMatch(/DROP-01 \(phase 1\) has no test/);
    const inDescribe = rawTest(`describe("${id('DROP', 1)} group", () => it("one", () => {}));`);
    expect(checkSpec([spec(def('DROP', 1))], [inDescribe], 2).errors[0]).toMatch(/DROP-01 \(phase 1\) has no test/);
    const unknownInDescribe = rawTest(
      `describe("${id('DROP', 9)} group", () => it("${id('DROP', 1)} one", () => {}));`,
    );
    expect(checkSpec([spec(def('DROP', 1))], [unknownInDescribe], 2).errors).toEqual([
      expect.stringMatching(/unknown spec ID DROP-09/),
    ]);
    const playwrightSuite = rawTest(`test.describe.serial("${id('DROP', 1)} group", () => test("one", () => {}));`);
    expect(checkSpec([spec(def('DROP', 1))], [playwrightSuite], 2).errors[0]).toMatch(
      /DROP-01 \(phase 1\) has no test/,
    );
    const unknownInPlaywrightSuite = rawTest(
      `test.describe("${id('DROP', 9)} group", () => test("${id('DROP', 1)} one", () => {}));`,
    );
    expect(checkSpec([spec(def('DROP', 1))], [unknownInPlaywrightSuite], 2).errors).toEqual([
      expect.stringMatching(/unknown spec ID DROP-09/),
    ]);
    for (const form of ['test.skip', 'it.only', 'test.each([1])'])
      expect(
        checkSpec([spec(def('DROP', 1))], [rawTest(`${form}("${id('DROP', 1)} case", () => {});`)], 2).errors,
      ).toEqual([]);
    const inTemplate = rawTest(`it.each([1])(\`${id('DROP', 1)} case %s\`, () => {});`);
    expect(checkSpec([spec(def('DROP', 1))], [inTemplate], 2).errors).toEqual([]);
  });

  it('fails on duplicate IDs', () => {
    const r = checkSpec([spec(`${def('DROP', 1)}\n${def('DROP', 1)}`)], [test(id('DROP', 1))], 1);
    expect(r.errors[0]).toMatch(/duplicate spec ID DROP-01/);
  });

  it('fails when an ID area is not declared in frontmatter', () => {
    const r = checkSpec([spec(def('TREE', 1))], [test(id('TREE', 1))], 1);
    expect(r.errors[0]).toMatch(/not in this file's frontmatter/);
  });

  it('fails on references to unknown IDs inside the spec', () => {
    const r = checkSpec([spec(`${def('DROP', 1)}\nSee ${id('DROP', 2)}.`)], [test(id('DROP', 1))], 1);
    expect(r.errors[0]).toMatch(/reference to unknown spec ID DROP-02/);
  });

  it('fails on malformed IDs and missing frontmatter', () => {
    expect(checkSpec([spec('- **[DRP-1]** typo')], [], 1).errors[0]).toMatch(/malformed/);
    expect(checkSpec([{ path: 'docs/spec/x.md', content: '# x' }], [], 1).errors[0]).toMatch(/frontmatter/);
  });
});

describe('checkDiff', () => {
  it('warns locally when spec changes without tests', () => {
    const r = checkDiff(['docs/spec/views.md'], '', false);
    expect(r.errors).toEqual([]);
    expect(r.warnings).toEqual(['docs/spec changed but no test changed']);
  });

  it('counts as a changed test only one whose spec IDs count: not a script’s test, not an end-to-end helper (R-167)', () => {
    const warns = (other: string) =>
      checkDiff(['docs/spec/views.md', other], '', false).warnings.includes('docs/spec changed but no test changed');
    expect(warns('scripts/arch/arch.test.ts')).toBe(true);
    expect(warns('tests/e2e/support/keys.ts')).toBe(true);
    expect(warns('packages/core/src/views.test.ts')).toBe(false);
    expect(warns('tests/e2e/views.spec.ts')).toBe(false);
  });

  it('errors on CI when code changes without spec or ADR', () => {
    const r = checkDiff(['packages/core/src/drop.ts'], 'feat: x', true);
    expect(r.errors[0]).toMatch(/without a docs\/spec or docs\/adr change/);
  });

  it('accepts a no-spec-change waiver on CI', () => {
    const r = checkDiff(['packages/core/src/drop.ts'], 'refactor: x\n\nno-spec-change: pure rename', true);
    expect(r.errors).toEqual([]);
  });

  it('requires a visual-change line when snapshots change (strict on CI)', () => {
    const changed = ['tests/visual/__snapshots__/x-darwin.png'];
    expect(checkDiff(changed, 'test: update', true).errors[0]).toMatch(/visual-change/);
    expect(checkDiff(changed, 'test: update\n\nvisual-change: new chip colour', true).errors).toEqual([]);
    expect(checkDiff(changed, '', false).warnings[0]).toMatch(/visual-change/);
  });

  it('watches apps/ and the Tauri shell as code too (ADR 046, Q21)', () => {
    for (const path of ['apps/app/src/store.ts', 'apps/app/src/App.vue', 'apps/app/src-tauri/tauri.conf.json']) {
      expect(checkDiff([path], 'feat: x', true).errors[0], path).toMatch(/without a docs\/spec or docs\/adr change/);
    }
    expect(checkDiff(['apps/app/src/store.test.ts', 'scripts/verify-fast.ts'], 'test: x', true).errors).toEqual([]);
  });

  it('passes when spec, tests and code change together', () => {
    const r = checkDiff(
      ['docs/spec/views.md', 'packages/core/src/drop.ts', 'packages/core/src/drop.test.ts'],
      '',
      true,
    );
    expect(r).toEqual({ errors: [], warnings: [], info: [] });
  });
});

describe('checkCommits (CI, Q21: each commit by its own message)', () => {
  it('a waiver in one commit of a push waives only that commit', () => {
    const r = checkCommits([
      { sha: 'aaaaaaa111', changed: ['apps/app/src/store.ts'], message: 'refactor: x\n\nno-spec-change: pure rename' },
      { sha: 'bbbbbbb222', changed: ['apps/app/src/App.vue'], message: 'feat: y' },
    ]);
    expect(r.errors).toHaveLength(1);
    expect(r.errors[0]).toMatch(/^bbbbbbb: code \(packages\/ or apps\/\) changed without/);
    expect(r.info[0]).toMatch(/^aaaaaaa: diff rule waived/);
  });

  it('a push whose commits each keep the rule passes', () => {
    expect(
      checkCommits([
        {
          sha: 'c1',
          changed: ['docs/spec/views.md', 'packages/core/src/x.ts', 'packages/core/src/x.test.ts'],
          message: 'feat',
        },
      ]).errors,
    ).toEqual([]);
  });
});

describe('which change spec:check judges (R-165)', () => {
  it('the hook’s message file, else CI’s commits since its base, else the staged or the working change', () => {
    expect(diffMode(['x', '--no-diff'], { CI: '1' })).toEqual({ kind: 'none' });
    expect(diffMode(['x', '--message-file', '.git/MSG'], { CI: '1' })).toEqual({ kind: 'message', file: '.git/MSG' });
    expect(diffMode(['x'], { CI: '1' })).toEqual({ kind: 'commits', base: 'HEAD~1' });
    expect(diffMode(['x'], { CI: '1', SPEC_CHECK_BASE: 'abc123' })).toEqual({ kind: 'commits', base: 'abc123' });
    expect(diffMode(['x'], { CI: '1', SPEC_CHECK_BASE: '' })).toEqual({ kind: 'commits', base: 'HEAD~1' });
    expect(diffMode(['x'], { CI: '1', SPEC_CHECK_BASE: '0000000000000000000000000000000000000000' })).toEqual({
      kind: 'none',
    }); // a new branch's push
    expect(diffMode(['x', '--staged'], {})).toEqual({ kind: 'staged' });
    expect(diffMode(['x'], {})).toEqual({ kind: 'working' });
  });
});
