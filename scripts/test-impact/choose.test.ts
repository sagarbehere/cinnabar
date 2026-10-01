import { describe, expect, it } from 'vitest';
import { choose, isTextOnly, textsIn, touchedOldLines, vueBlock, type ChooseInput, type FileChange, type Hunk, type ImpactMap, type MapTest } from './choose';

// ADR 042: the chooser's rules. Spec IDs don't apply (it's tooling); the ADR is the reference.

const t = (id: string, lines: MapTest['lines'], title = id): MapTest => ({ id, file: id.replace(/:\d+$/, ''), title, lines });
const map: ImpactMap = {
  commit: 'abc1234', recordedAt: '2026-10-01T00:00:00Z', machine: 'mac',
  tests: [
    t('tests/e2e/a.spec.ts:5', { 'apps/app/src/store.ts': [[10, 20]], 'packages/ui/src/components/TaskRow.vue': [[40, 60]] }, 'rows › [UI-07] rows'),
    t('tests/e2e/a.spec.ts:30', { 'apps/app/src/store.ts': [[10, 12]] }, 'rows › [UI-69] edit'),
    t('tests/e2e/b.spec.ts:8', { 'apps/app/src/store.ts': [[100, 110]] }),
    t('tests/e2e/c.spec.ts:3', {}),
    t('tests/e2e/d.spec.ts:3', {}),
    t('tests/e2e/e.spec.ts:3', {}),
    t('tests/e2e/f.spec.ts:3', {}),
  ],
  mappable: { 'apps/app/src/store.ts': [[10, 20], [100, 110]], 'packages/ui/src/components/TaskRow.vue': [[5, 60]] },
};
const hunk = (oldStart: number, removed: string[], added: string[], newStart = oldStart): Hunk =>
  ({ oldStart, oldCount: removed.length, newStart, newCount: added.length, removed, added });
const change = (path: string, hunks: Hunk[], extra: Partial<FileChange> = {}): FileChange => ({ path, status: 'modified', hunks, ...extra });
const input = (changes: FileChange[], over: Partial<ChooseInput> = {}): ChooseInput =>
  ({ map, mapAge: 1, changes, testSources: { 'tests/e2e/a.spec.ts': "getByRole('button', { name: 'Save view' })", 'tests/e2e/b.spec.ts': 'nothing' }, ...over });

const VUE = ['<script setup lang="ts">', 'const a = 1;', '</script>', '', '<template>', '  <button>Save view</button>', '  <span :title="x">Hi</span>', '</template>', '', '<style scoped>', '.a { color: red; }', '</style>'].join('\n');

describe('choosing end-to-end tests (ADR 042)', () => {
  it('a changed line runs the tests that ran it, and only those', () => {
    const c = choose(input([change('apps/app/src/store.ts', [hunk(15, ['  x();'], ['  y();'])])]));
    expect(c.mode).toBe('some');
    expect(c.tests).toEqual(['tests/e2e/a.spec.ts:5']);
    expect(c.reasons.join()).toContain('apps/app/src/store.ts:15');
  });

  it('a pure insertion counts the lines around it', () => {
    expect(touchedOldLines(hunk(11, [], ['  z();']))).toEqual([11, 12]);
    expect(choose(input([change('apps/app/src/store.ts', [hunk(11, [], ['  z();'])])])).tests).toEqual(['tests/e2e/a.spec.ts:30', 'tests/e2e/a.spec.ts:5']);
  });

  it('blank lines, comments and .ts lines without code run nothing', () => {
    expect(choose(input([change('apps/app/src/store.ts', [hunk(15, ['  // old'], ['  // new'])])])).mode).toBe('none');
    expect(choose(input([change('apps/app/src/store.ts', [hunk(50, ['  a: string;'], ['  a: number;'])])])).mode).toBe('none');
  });

  it('only docs: no tests; docs/spec runs the tests named after changed rules', () => {
    expect(choose(input([change('docs/progress.md', [hunk(1, ['a'], ['b'])])])).mode).toBe('docs');
    const c = choose(input([change('docs/spec/ui.md', [hunk(3, ['- **[UI-69]** old'], ['- **[UI-69]** new'])])]));
    expect(c.tests).toEqual(['tests/e2e/a.spec.ts:30']);
  });

  it('a changed test file runs all of it', () => {
    const c = choose(input([change('tests/e2e/b.spec.ts', [hunk(1, ['a'], ['b'])])]));
    expect(c).toMatchObject({ mode: 'some', files: ['tests/e2e/b.spec.ts'], tests: [], chosen: 1 });
  });

  it('shared ground, no map, an old map or a map off this branch run everything', () => {
    expect(choose(input([change('package.json', [])])).mode).toBe('all');
    expect(choose(input([change('packages/ui/tokens.css', [])])).mode).toBe('all');
    expect(choose(input([change('tests/e2e/support.ts', [])])).mode).toBe('all');
    const code = [change('apps/app/src/store.ts', [hunk(15, ['x'], ['y'])])];
    expect(choose(input(code, { map: null })).mode).toBe('all');
    expect(choose(input(code, { mapAge: 21 })).mode).toBe('all');
    expect(choose(input(code, { mapAge: 20 })).mode).toBe('some');
    expect(choose(input(code, { mapAge: null })).mode).toBe('all');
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
