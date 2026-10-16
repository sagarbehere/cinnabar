import { describe, expect, it } from 'vitest';
import { choose, docsSteps, fastSteps, isTextOnly, notYetPassed, mentions, textsIn, vueBlock, type ChooseInput, type FileChange, type Hunk, type ImpactMap, type MapTest } from './choose';

// ADR 042: the chooser's rules. Spec IDs don't apply (it's tooling); the ADR is the reference.

const t = (id: string, lines: MapTest['lines'], title = id): MapTest => ({ id, file: id.replace(/:\d+$/, ''), title, lines });
const map: ImpactMap = {
  commit: 'abc1234', recordedAt: '2026-10-01T00:00:00Z', machine: 'mac',
  tests: [
    t('tests/e2e/a.spec.ts:5', { 'apps/app/src/store.ts': [[10, 20]], 'packages/ui/src/components/TaskRow.vue': [[40, 60]] }, 'rows › [UI-07] rows'),
    t('tests/e2e/a.spec.ts:30', { 'apps/app/src/store.ts': [[10, 12]] }, 'rows › [UI-69] edit'),
    t('tests/e2e/b.spec.ts:8', { 'apps/app/src/store.ts': [[100, 110]], 'packages/storage/src/tasks-view.ts': [[8, 9], [12, 12], [14, 14]] }),
    t('tests/e2e/c.spec.ts:3', { 'packages/storage/src/tasks-view.ts': [[2, 2]] }),
    t('tests/e2e/d.spec.ts:3', { 'tests/perf/dataset.ts': [[1, 5]] }),
    t('tests/e2e/e.spec.ts:3', {}),
    t('tests/e2e/f.spec.ts:3', {}),
  ],
  mappable: {
    'apps/app/src/store.ts': [[10, 20], [100, 110]], 'packages/ui/src/components/TaskRow.vue': [[5, 60]],
    'packages/storage/src/tasks-view.ts': [[2, 2], [8, 9], [12, 12], [14, 14], [17, 18]], 'tests/perf/dataset.ts': [[1, 5]],
  },
  unreadable: ['packages/filter/src/generated/parser.js'],
};
// A file whose multi-line SQL string has coverage only on its `${…}` line (12), as recorded for tasks_v.
const VIEW = 'packages/storage/src/tasks-view.ts';
const VIEW_TEXT = [
  "import type { Row } from './row';", "import { sql } from './sql';", '', 'export interface Options {', '  limit: number;', '}', '',
  'export function view(o: Options): string {', '  const q = sql`', '    SELECT id,', '      created_at,', '      ${o.limit} AS n', '    FROM task`;', '  return q;', '}', '',
  'export function other(): number {', '  return 1;', '}', '',
].join('\n');
const hunk = (oldStart: number, removed: string[], added: string[], newStart = oldStart): Hunk =>
  ({ oldStart, oldCount: removed.length, newStart, newCount: added.length, removed, added });
const change = (path: string, hunks: Hunk[], extra: Partial<FileChange> = {}): FileChange => ({ path, status: 'modified', hunks, ...extra });
/** Every spec file the map names exists (with no text of interest), as in the tree the map was recorded on (R-90). */
const mapFiles = Object.fromEntries(map.tests.map((t) => [t.file, '']));
const input = (changes: FileChange[], over: Partial<ChooseInput> = {}): ChooseInput =>
  ({ map, mapAge: 1, changes, nodeLoads: {}, ...over, testSources: { ...mapFiles, 'tests/e2e/a.spec.ts': "getByRole('button', { name: 'Save view' })", 'tests/e2e/b.spec.ts': 'nothing', ...over.testSources } });

const VUE = ['<script setup lang="ts">', 'const a = 1;', '</script>', '', '<template>', '  <button>Save view</button>', '  <span :title="x">Hi</span>', '</template>', '', '<style scoped>', '.a { color: red; }', '</style>'].join('\n');

describe('choosing end-to-end tests (ADR 042)', () => {
  it('a changed line runs the tests that ran it, and only those', () => {
    const c = choose(input([change('apps/app/src/store.ts', [hunk(15, ['  x();'], ['  y();'])])]));
    expect(c.mode).toBe('some');
    expect(c.tests).toEqual(['tests/e2e/a.spec.ts:5']);
    expect(c.reasons.join()).toContain('apps/app/src/store.ts:15');
  });

  it('blank lines, comments and lines inside a type run nothing', () => {
    expect(choose(input([change('apps/app/src/store.ts', [hunk(15, ['  // old'], ['  // new'])])])).mode).toBe('none');
    expect(choose(input([change(VIEW, [hunk(5, ['  limit: number;'], ['  limit: string;'])], { oldText: VIEW_TEXT })])).mode).toBe('none');
  });

  it('a changed line without coverage (a multi-line string) runs the tests that ran the code around it (ADR 048)', () => {
    const c = choose(input([change(VIEW, [hunk(11, ['      created_at,'], ['      updated_at,'])], { oldText: VIEW_TEXT })]));
    expect(c.tests).toEqual(['tests/e2e/b.spec.ts:8']);
    expect(c.reasons.join()).toContain(`${VIEW}:11`);
  });

  it('an insertion runs the tests that ran the block it lands in, even after a closing brace (ADR 048)', () => {
    expect(choose(input([change(VIEW, [hunk(13, [], ['  log(q);'], 14)], { oldText: VIEW_TEXT })])).tests).toEqual(['tests/e2e/b.spec.ts:8']);
    const decl = choose(input([change(VIEW, [hunk(16, [], ['export function more(): number {', '  return 2;', '}'], 17)], { oldText: VIEW_TEXT })]));
    expect(decl.mode).toBe('none');
    const code = choose(input([change(VIEW, [hunk(16, [], ['register(view);'], 17)], { oldText: VIEW_TEXT })]));
    expect(code.tests).toEqual(['tests/e2e/b.spec.ts:8', 'tests/e2e/c.spec.ts:3']);
  });

  it('a changed line of a string that starts with *, and a blank line made code, are code (review F1, F2)', () => {
    const starred = VIEW_TEXT.replace('      created_at,', '      * 2,');
    const star = choose(input([change(VIEW, [hunk(11, ['      * 2,'], ['      * 3,'])], { oldText: starred, newText: starred.replace('* 2', '* 3') })]));
    expect(star.tests).toEqual(['tests/e2e/b.spec.ts:8']);
    const blankToCode = VIEW_TEXT.replace(/\n\nexport function other/, '\nregister(view);\nexport function other');
    const code = choose(input([change(VIEW, [hunk(16, [''], ['register(view);'])], { oldText: VIEW_TEXT, newText: blankToCode })]));
    expect(code.tests).toEqual(['tests/e2e/b.spec.ts:8', 'tests/e2e/c.spec.ts:3']);
    const commented = VIEW_TEXT.replace(/\n\nexport function other/, '\n// register(view);\nexport function other');
    const uncomment = choose(input([change(VIEW, [hunk(16, ['// register(view);'], ['register(view);'])], { oldText: commented, newText: blankToCode })]));
    expect(uncomment.tests).toEqual(['tests/e2e/b.spec.ts:8', 'tests/e2e/c.spec.ts:3']);
    const reword = choose(input([change(VIEW, [hunk(16, ['// register(view);'], ['// register(it);'])], { oldText: commented, newText: commented.replace('(view)', '(it)') })]));
    expect(reword.mode).toBe('none');
  });

  it('a type made into a value, or a type import into a value import, is judged by the new code (review F7)', () => {
    const toValue = VIEW_TEXT.replace("import type { Row } from './row';", "import { Row } from './row';");
    const c = choose(input([change(VIEW, [hunk(1, ["import type { Row } from './row';"], ["import { Row } from './row';"])], { oldText: VIEW_TEXT, newText: toValue })]));
    expect(c.tests).toEqual(['tests/e2e/b.spec.ts:8', 'tests/e2e/c.spec.ts:3']);
    const old = VIEW_TEXT.replace('export interface Options {\n  limit: number;\n}', 'export type Mode = string;\n\n');
    const now = old.replace('export type Mode = string;', 'export const Mode = pick();');
    const v = choose(input([change(VIEW, [hunk(4, ['export type Mode = string;'], ['export const Mode = pick();'])], { oldText: old, newText: now })]));
    expect(v.tests).toEqual(['tests/e2e/b.spec.ts:8', 'tests/e2e/c.spec.ts:3']);
  });

  it('shared ground runs everything even when the map saw it run (review F4)', () => {
    const schema = 'packages/storage/src/schema.ts';
    const c = choose(input([change(schema, [hunk(3, ['a'], ['b'])])], { map: { ...map, mappable: { ...map.mappable, [schema]: [[1, 9]] } } }));
    expect(c.mode).toBe('all');
  });

  it('a file the map saw run is app code, wherever it lives (ADR 048)', () => {
    const c = choose(input([change('tests/perf/dataset.ts', [hunk(3, ['x();'], ['y();'])])]));
    expect(c.tests).toEqual(['tests/e2e/d.spec.ts:3']);
  });

  it('a path no rule knows, or a file whose source map was unreadable, runs everything and says why (ADR 048)', () => {
    const unknown = choose(input([change('apps/app/public/icon.bin', [])]));
    expect(unknown.mode).toBe('all');
    expect(unknown.reasons.at(-1)).toContain('apps/app/public/icon.bin');
    expect(choose(input([change('somewhere/new.thing', [])])).reasons.at(-1)).toContain('somewhere/new.thing');
    const parser = choose(input([change('packages/filter/src/generated/parser.js', [hunk(3, ['a'], ['b'])])]));
    expect(parser.mode).toBe('all');
    expect(parser.reasons.at(-1)).toContain('source map');
  });

  it('the snapshots run for a change in ui, core or filter, not in the app or storage (ADR 048)', () => {
    const visual = (path: string) => choose(input([change(path, [hunk(15, ['  // a'], ['  // b'])])])).visual;
    expect(visual('packages/core/src/commands/defaults.ts')).toBe(true);
    expect(visual('packages/filter/src/fields.ts')).toBe(true);
    expect(visual('apps/app/src/store.ts')).toBe(false);
    expect(visual('packages/storage/src/tasks-view.ts')).toBe(false);
    expect(visual('packages/core/src/tasks.test.ts')).toBe(false);
  });

  it('only docs: no end-to-end tests; docs/spec adds the unit tests (ADR 048, Q23)', () => {
    expect(choose(input([change('docs/progress.md', [hunk(1, ['a'], ['b'])])]))).toMatchObject({ mode: 'docs', unitTests: false });
    const spec = choose(input([change('docs/spec/ui.md', [hunk(3, ['- **[UI-69]** old'], ['- **[UI-69]** new'])])]));
    expect(spec).toMatchObject({ mode: 'docs', unitTests: true, tests: [] });
  });

  it('spec rules choose the tests named after them only alongside app code (ADR 048, decision 8)', () => {
    const rule = change('docs/spec/ui.md', [hunk(3, ['- **[UI-69]** old'], ['- **[UI-69]** new'])]);
    expect(choose(input([rule, change('apps/app/src/store.ts', [hunk(15, ['  x();'], ['  y();'])])])).tests).toEqual(['tests/e2e/a.spec.ts:30', 'tests/e2e/a.spec.ts:5']);
    expect(choose(input([rule, change('scripts/x.ts', [hunk(1, ['a'], ['b'])])])).mode).toBe('none');
  });

  it('a spec line whose IDs are malformed or of an unknown area chooses nothing by them (R-41 review, F4)', () => {
    const code = change('apps/app/src/store.ts', [hunk(15, ['  x();'], ['  y();'])]);
    const odd = change('docs/spec/ui.md', [hunk(3, ['- **[UI-6]** [FOO-69] old'], ['- **[UI-6]** [FOO-69] [UI-690] new'])]);
    expect(choose(input([odd, code])).tests).toEqual(['tests/e2e/a.spec.ts:5']); // by the code alone: not [UI-69]'s test
  });

  it('a changed test file runs all of it', () => {
    const c = choose(input([change('tests/e2e/b.spec.ts', [hunk(1, ['a'], ['b'])])]));
    expect(c).toMatchObject({ mode: 'some', files: ['tests/e2e/b.spec.ts'], tests: [], chosen: 1 });
  });

  it('shared ground, no map, an old map or a map off this branch run everything', () => {
    expect(choose(input([change('package.json', [])])).mode).toBe('all');
    expect(choose(input([change('packages/ui/tokens.css', [])])).mode).toBe('all');
    expect(choose(input([change('tests/e2e/support.ts', [])])).mode).toBe('all'); // not a helper module: shared
    const code = [change('apps/app/src/store.ts', [hunk(15, ['x'], ['y'])])];
    expect(choose(input(code, { map: null })).mode).toBe('all');
    expect(choose(input(code, { mapAge: 21 })).mode).toBe('all');
    expect(choose(input(code, { mapAge: 20 })).mode).toBe('some');
    expect(choose(input(code, { mapAge: null })).mode).toBe('all');
  });

  it('a test chosen both by its line and with its whole file counts once, not zero (found 2026-10-10: "0 of 184")', () => {
    const c = choose(input([change('apps/app/src/store.ts', [hunk(15, ['x'], ['y'])]), change('tests/e2e/a.spec.ts', [hunk(1, ['a'], ['b'])])]));
    expect(c).toMatchObject({ mode: 'some', files: ['tests/e2e/a.spec.ts'], tests: [], chosen: 2 });
  });

  it('more than half the suite runs everything', () => {
    const c = choose(input([change('apps/app/src/store.ts', [hunk(10, ['x'], ['y']), hunk(105, ['x'], ['y'])]), change('tests/e2e/c.spec.ts', [hunk(1, ['a'], ['b'])])]));
    expect(c.mode).toBe('all'); // 4 of 7
    expect(c.reasons.at(-1)).toContain('4 of 7');
  });

  it('a .vue file: script and template lines by coverage, a style change the whole component', () => {
    const vue = 'packages/ui/src/components/TaskRow.vue';
    const style = choose(input([change(vue, [hunk(11, ['.a { color: red; }'], ['.a { color: blue; }'])], { oldText: VUE })]));
    expect(style.tests).toEqual(['tests/e2e/a.spec.ts:5']);
    expect(style.visual).toBe(true);
    expect(vueBlock(VUE, 2)).toBe('script');
    expect(vueBlock(VUE, 6)).toBe('template');
    expect(vueBlock(VUE, 11)).toBe('style');
  });

  it('a text-only template change runs only the tests that mention the old text', () => {
    const vue = 'packages/ui/src/components/TaskRow.vue';
    const h = hunk(6, ['  <button>Save view</button>'], ['  <button>Save the view</button>']);
    expect(isTextOnly(h)).toBe(true);
    const c = choose(input([change(vue, [h], { oldText: VUE })]));
    expect(c).toMatchObject({ mode: 'some', tests: [], files: ['tests/e2e/a.spec.ts'] });
    expect(c.reasons.join()).toContain('“Save view”');
    // A changed binding or tag isn't text-only.
    expect(isTextOnly(hunk(7, ['  <span :title="x">Hi</span>'], ['  <span :title="y">Hi</span>']))).toBe(false);
    expect(isTextOnly(hunk(6, ['  <button>Save view</button>'], ['  <a>Save view</a>']))).toBe(false);
    expect(isTextOnly(hunk(6, ['  <b class="x" title="Old">A</b>'], ['  <b class="y" title="Old">A</b>']))).toBe(false); // a class is code
    expect(isTextOnly(hunk(6, ['  <b class="x" title="Old">A</b>'], ['  <b class="x" title="New">A</b>']))).toBe(true);
  });

  it('only text the change removed counts, not text still on the new line (found 2026-10-01: type="button")', () => {
    const vue = 'packages/ui/src/components/TaskRow.vue';
    const old = VUE.replace('<button>Save view</button>', '<button type="button" class="empty-button">Save view</button>');
    const h = hunk(6, ['  <button type="button" class="empty-button">Save view</button>'], ['  <button type="button" class="empty-button">Save the view</button>']);
    const c = choose(input([change(vue, [h], { oldText: old })], { testSources: { 'tests/e2e/a.spec.ts': "'Save view'", 'tests/e2e/b.spec.ts': "type: 'button'" } }));
    expect(c).toMatchObject({ mode: 'some', files: ['tests/e2e/a.spec.ts'] });
  });

  it('from code, only strings that look like words shown to a person count (ADR 062)', () => {
    expect(textsIn(["if (c.action === 'set') return", "label: 'Due'", "name: 'Save view'", "kind: 'drop-preview'"], { code: true })).toEqual(['Due', 'Save view', 'drop-preview']);
    expect(textsIn(["if (c.action === 'set') return"])).toEqual(['set']); // a template's text always counts
    const removed = change('apps/app/src/store.ts', [hunk(15, ["  if (c.action === 'set') x();"], ['  y();'])]);
    expect(choose(input([removed], { testSources: { 'tests/e2e/b.spec.ts': "await page.coverage.startJSCoverage({ resetOnNavigation: false }); // 'set'" } })).files).toEqual([]);
  });

  it('removed text is matched as a whole word, not inside an identifier (ADR 062)', () => {
    expect(mentions('startJSCoverage({ resetOnNavigation: false })', 'set')).toBe(false);
    expect(mentions("getByRole('button', { name: 'Save view' })", 'Save view')).toBe(true);
    expect(mentions('toContainText("Due date")', 'Due')).toBe(true);
    expect(mentions('a.b(c)', 'b(c')).toBe(true); // regex characters are literal
  });

  it('text a test might look for: strings and text between tags', () => {
    expect(textsIn([`toast('Deleted “x”')`, '<b>Save view</b>', 'x = "ab"', "import a from './b/c'"])).toEqual(['Deleted “x”', 'Save view']);
  });

  it('new files run nothing by themselves; deleted or renamed ones what ran them', () => {
    expect(choose(input([change('apps/app/src/new.ts', [hunk(0, [], ['x'])], { status: 'added' })])).mode).toBe('none');
    expect(choose(input([change('apps/app/src/other.ts', [], { status: 'renamed', oldPath: 'apps/app/src/store.ts' })])).tests).toHaveLength(3);
  });

  it('unit tests, scripts and stories run no end-to-end tests; a story change runs the snapshots', () => {
    const c = choose(input([change('packages/ui/src/stories/TaskRow.story.vue', [hunk(3, ['a'], ['b'])]), change('scripts/x.ts', [hunk(1, ['a'], ['b'])])]));
    expect(c).toMatchObject({ mode: 'none', visual: true });
  });
});

describe('what a spec loads in Node (ADR 058)', () => {
  const FIX = 'tests/e2e/support/fixtures.ts';
  const ROWS = 'tests/e2e/support/rows.ts';
  const ENTRY = 'tests/e2e/support/entry.ts'; // loads rows.ts
  const ADAPTER = 'packages/storage/src/sqlite-adapter.ts';
  const nodeLoads = {
    'tests/e2e/a.spec.ts': [FIX, ROWS], 'tests/e2e/b.spec.ts': [FIX, ENTRY, ROWS], 'tests/e2e/c.spec.ts': [FIX, 'tests/e2e/support/dataset.ts', ADAPTER],
    'tests/e2e/d.spec.ts': [FIX], 'tests/e2e/e.spec.ts': [FIX], 'tests/e2e/f.spec.ts': [FIX],
  };
  const helperText = { ...input([]).testSources, [ENTRY]: "getByRole('menuitem', { name: 'Pin as view' })" };
  const on = (changes: FileChange[]) => choose(input(changes, { nodeLoads, testSources: helperText }));

  it('a changed helper runs every spec that loads it, directly or through another helper, and no other (the escape check)', () => {
    const c = on([change(ROWS, [hunk(3, ['a();'], ['b();'])])]);
    expect(c).toMatchObject({ mode: 'some', files: ['tests/e2e/a.spec.ts', 'tests/e2e/b.spec.ts'], tests: [] });
    expect(c.reasons).toContain(`tests/e2e/b.spec.ts loads ${ROWS} in Node`);
    expect(on([change(ENTRY, [hunk(3, ['a();'], ['b();'])])]).files).toEqual(['tests/e2e/b.spec.ts']);
  });

  it('a helper every spec loads runs everything, through the 50% rule', () => {
    expect(on([change(FIX, [hunk(3, ['a();'], ['b();'])])])).toMatchObject({ mode: 'all' });
  });

  it('a deleted or renamed helper runs everything: which specs loaded it is unknown', () => {
    const gone = on([change(ROWS, [], { status: 'deleted', oldPath: ROWS })]);
    expect(gone.mode).toBe('all');
    expect(gone.reasons.at(-1)).toContain(`${ROWS} was deleted`);
    expect(on([change('tests/e2e/support/cells.ts', [], { status: 'renamed', oldPath: ROWS })]).mode).toBe('all');
  });

  it('code a helper runs in Node chooses the specs that load it, though the map never saw it run', () => {
    const c = on([change(ADAPTER, [hunk(3, ['a();'], ['b();'])])]);
    expect(c).toMatchObject({ mode: 'some', files: ['tests/e2e/c.spec.ts'] });
    // App code the browser ran too: both routes.
    const both = on([change(VIEW, [hunk(2, ["import { sql } from './sql';"], ["import { sql } from './sql2';"])], { oldText: VIEW_TEXT })]);
    expect(both.tests).toEqual(['tests/e2e/c.spec.ts:3']);
    const loaded = choose(input([change(VIEW, [hunk(2, ["import { sql } from './sql';"], ["import { sql } from './sql2';"])], { oldText: VIEW_TEXT })], { nodeLoads: { 'tests/e2e/a.spec.ts': [VIEW] } }));
    expect(loaded).toMatchObject({ tests: ['tests/e2e/c.spec.ts:3'], files: ['tests/e2e/a.spec.ts'] });
  });

  it('text a helper looks for counts for the specs that load it', () => {
    const c = on([change('packages/ui/src/components/TaskRow.vue', [hunk(6, ['  <button>Pin as view</button>'], ['  <button>Pin to sidebar</button>'])], { oldText: VUE })]);
    expect(c.files).toEqual(['tests/e2e/b.spec.ts']);
    expect(c.reasons.join()).toContain(`tests/e2e/b.spec.ts loads ${ENTRY}, which mentions changed text “Pin as view”`);
  });

  it('what no spec loads, and no test ran, still runs nothing', () => {
    expect(on([change('scripts/x.ts', [hunk(1, ['a'], ['b'])])]).mode).toBe('none');
  });
});

describe('targets that no longer exist (R-90)', () => {
  it('a spec file deleted since the map is no target, and when none is left the choice is none, not the whole suite', () => {
    const changed = [change('apps/app/src/store.ts', [hunk(15, ['  x();'], ['  y();'])])];
    expect(choose(input(changed)).tests).toEqual(['tests/e2e/a.spec.ts:5']);
    const { 'tests/e2e/a.spec.ts': _gone, ...rest } = { ...mapFiles };
    expect(choose({ ...input(changed), testSources: rest })).toMatchObject({ mode: 'none', tests: [], files: [] });
  });
});

describe('what verify:fast runs for a choice (ADR 121)', () => {
  it('leaves the whole suite to the full run, and runs a precise choice and its snapshots', () => {
    expect(fastSteps({ mode: 'all', visual: true })).toMatchObject({ e2e: false, visual: false, deferred: expect.stringContaining('full run') });
    expect(fastSteps({ mode: 'some', visual: true })).toEqual({ e2e: true, visual: true });
    expect(fastSteps({ mode: 'none', visual: true })).toEqual({ e2e: false, visual: true });
    // A change of only docs never asks for snapshots: choose() decides that, so fastSteps needn't check it again (R-90).
    expect(choose(input([change('docs/spec/ui.md', [hunk(1, ['a'], ['b'])])])).visual).toBe(false);
  });
});

describe('what an earlier pass already tested (ADR 122)', () => {
  it('leaves out a file whose content passed; one changed since keeps its whole diff from the map, a rename by either path', () => {
    const earlier = change('packages/core/src/a.ts', [{ oldStart: 3, oldCount: 1, newStart: 3, newCount: 1, removed: ['a'], added: ['b'] }]);
    const later = change('packages/core/src/b.ts', [{ oldStart: 9, oldCount: 1, newStart: 9, newCount: 1, removed: ['c'], added: ['d'] }]);
    const moved = change('packages/core/src/c2.ts', [], { status: 'renamed', oldPath: 'packages/core/src/c.ts' });
    expect(notYetPassed([earlier, later, moved], new Set(['packages/core/src/b.ts']))).toEqual([later]);
    expect(notYetPassed([earlier, later, moved], new Set(['packages/core/src/c.ts']))).toEqual([moved]);
    expect(notYetPassed([earlier], new Set())).toEqual([]); // nothing new since the pass
  });
});

describe('a change of only docs (ADR 048, R-101)', () => {
  it('runs the docs and spec checks; with docs/spec among them, the unit tests and the count a spec file moves', () => {
    expect(docsSteps(choose(input([change('docs/progress.md', [])])))).toEqual(['docs:check', 'spec:check']);
    expect(docsSteps(choose(input([change('docs/spec/ui.md', [])])))).toEqual(['docs:check', 'spec:check', 'test', 'arch:spec']);
  });
});
