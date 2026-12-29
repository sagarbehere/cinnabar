import { readdirSync, readFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { ESLint } from 'eslint';
import {
  E2E_ONLY_RULE,
  eslintThreads,
  FULL_RUN_ONLY,
  JSCPD_IGNORE,
  leftOutDirective,
  rootCodeFiles,
  rulesLeftOut,
  SPEC_SIGNATURE_RULES,
  specOnlyCounts,
} from './collect';
import {
  belowBaseline,
  increases,
  keepRules,
  overBy,
  parseBaseline,
  ratchet,
  summary,
  total,
  type Counts,
} from './baseline';
import { exceptionsByRule, scanFile, signaturesFor, suppressions } from './scan';
import { COMMAND_AREAS, REKA_STYLE_PARTS, SIGNATURES, type Signature } from './signatures';
import { REPO_ROOT } from '../lib/paths';
import { BUILTIN_VIEWS } from '../../packages/core/src/views';

const sig: Signature = {
  id: 'plural',
  pattern: /=== 1 \? '' : 's'/,
  scope: ['packages/*/src/**/*.ts'],
  allowed: ['packages/core/src/plural.ts'],
  owner: 'plural()',
};

describe('the ratchet (ADR 046)', () => {
  it('ESLint lints on the cores but four, at least one (206 s on one thread, 66 s on ten, the same report)', () => {
    expect([1, 4, 5, 8, 14].map((cores) => eslintThreads(cores, 48, 48))).toEqual([1, 1, 1, 4, 10]);
  });

  it('ADR 267: ESLint takes no more threads than free memory holds above the stop line, at least one', () => {
    // 48 GB: the stop line keeps 4.8 GB, the base 5; each thread 2.5.
    expect([38.4, 16.8, 12.3, 12.29, 9.8, 2].map((free) => eslintThreads(14, free, 48))).toEqual([10, 2, 1, 1, 1, 1]);
    expect(eslintThreads(14, 22.3, 48)).toBe(5);
    // The cores still cap it on a machine with memory to spare.
    expect(eslintThreads(8, 100, 128)).toBe(4);
  });

  it('ESLint also reads the code files at the root: every form of config, not docs or data', () => {
    const names = ['eslint.config.js', '.dependency-cruiser.cjs', '.dependency-cruiser.arch.mjs', 'vitest.config.ts'];
    expect(rootCodeFiles([...names, 'package.json', 'README.md', 'apps', '.prettierrc.json'])).toEqual(
      [...names].sort(),
    );
  });

  const baseline: Counts = { 'eslint/max-lines': { 'a.ts': 10, 'b.ts': 3 } };

  it('passes when nothing rose, and fails on a rise, a new file or a new rule', () => {
    expect(increases(baseline, { 'eslint/max-lines': { 'a.ts': 9 } })).toEqual([]);
    expect(increases(baseline, { 'eslint/max-lines': { 'a.ts': 11 }, 'eslint/complexity': { 'c.ts': 1 } })).toEqual([
      { rule: 'eslint/complexity', file: 'c.ts', baseline: 0, current: 1 },
      { rule: 'eslint/max-lines', file: 'a.ts', baseline: 10, current: 11 },
    ]);
  });

  it('only ever lowers the baseline, and drops entries that reach 0', () => {
    const lowered = ratchet(baseline, {
      'eslint/max-lines': { 'a.ts': 4, 'b.ts': 9 },
      'eslint/complexity': { 'c.ts': 2 },
    });
    expect(lowered).toEqual({ 'eslint/max-lines': { 'a.ts': 4, 'b.ts': 3 } });
    expect(ratchet(baseline, {})).toEqual({});
    expect(total(baseline)).toBe(13);
  });

  it('a rule a run left out keeps the baseline’s counts: never read as fixed, never lowering the baseline (ADR 122)', () => {
    const floating = 'eslint/@typescript-eslint/no-floating-promises';
    const base: Counts = { ...baseline, [floating]: { 'x.ts': 2 } };
    const fastRun: Counts = { 'eslint/max-lines': { 'a.ts': 10, 'b.ts': 3 } }; // the rule wasn't run
    const kept = keepRules(fastRun, base, [floating]);
    expect(kept[floating]).toEqual({ 'x.ts': 2 });
    expect(ratchet(base, kept)[floating]).toEqual({ 'x.ts': 2 });
    expect(increases(base, kept)).toEqual([]);
    expect(keepRules({ [floating]: { 'y.ts': 1 } }, baseline, [floating])).toEqual({}); // no baseline entry: nothing to keep
  });

  it('the rules verify:fast leaves to the full run are exactly those only the type-aware blocks hold (ADR 122, review F2 of 448b139)', () => {
    expect(FULL_RUN_ONLY).toEqual(['eslint/@typescript-eslint/no-floating-promises']);
  });

  it('the duplication check covers tests, unit tests included (ADR 046, ADR 123 decision 2, R-100)', () => {
    expect(JSCPD_IGNORE.filter((glob) => /test|spec|tests\//.test(glob))).toEqual([]);
  });

  it('a change to docs/spec alone counts only the e2e-only rule: the others keep the baseline, a lower count ratchets, a higher one fails (R-101)', () => {
    const base: Counts = { ...baseline, [E2E_ONLY_RULE]: { 'docs/spec/ui.md': 3 } };
    const left = rulesLeftOut(base, { fast: false, specOnly: true });
    expect(left.sort()).toEqual(Object.keys(baseline).sort());
    const lower = keepRules({ [E2E_ONLY_RULE]: { 'docs/spec/ui.md': 2 } }, base, left);
    expect(ratchet(base, lower)).toEqual({ ...baseline, [E2E_ONLY_RULE]: { 'docs/spec/ui.md': 2 } });
    expect(increases(base, keepRules({ [E2E_ONLY_RULE]: { 'docs/spec/ui.md': 4 } }, base, left))).toEqual([
      { rule: E2E_ONLY_RULE, file: 'docs/spec/ui.md', baseline: 3, current: 4 },
    ]);
    expect(rulesLeftOut(base, { fast: true, specOnly: false })).toEqual(FULL_RUN_ONLY);
    expect(rulesLeftOut(base, { fast: false, specOnly: false })).toEqual([]);
  });

  it('a change to docs/spec alone counts the signatures that read the spec in its files, the rest of their files kept (review F1 of d1a41a7)', () => {
    expect(SPEC_SIGNATURE_RULES).toEqual(['owner/desktop-app-wording']);
    const rule = 'owner/desktop-app-wording';
    const base: Counts = { [rule]: { 'infra/relay/README.md': 1, 'docs/spec/sync-security.md': 2 } };
    const kept = keepRules({}, base, Object.keys(base));
    expect(specOnlyCounts(kept, { [rule]: { 'docs/spec/ui.md': 1 } })[rule]).toEqual({
      'infra/relay/README.md': 1,
      'docs/spec/ui.md': 1,
    });
    expect(increases(base, specOnlyCounts(kept, { [rule]: { 'docs/spec/ui.md': 1 } }))).toEqual([
      { rule, file: 'docs/spec/ui.md', baseline: 0, current: 1 },
    ]);
    expect(specOnlyCounts(keepRules({}, {}, []), {})[rule]).toBeUndefined();
  });

  it('reasoned exceptions are tallied by rule, and three to one rule say it may be wrong (R-90, ADR 046 decision 8)', () => {
    const hit = (rule: string) => ({ rule, file: 'x.ts', line: 1 });
    expect(exceptionsByRule([hit('b'), hit('a'), hit('b'), hit('b')])).toEqual([
      { rule: 'a', count: 1, mayBeWrong: false },
      { rule: 'b', count: 3, mayBeWrong: true },
    ]);
  });

  it('keeps its three units apart: violations, how far over the size limits, duplicated lines', () => {
    expect(
      summary({ 'owner/clock-now': { 'a.ts': 2 }, 'eslint/max-lines': { 'a.ts': 300 }, 'dup/jscpd': { 'a.ts': 40 } }),
    ).toEqual({ violations: 2, overLimits: 300, duplicatedLines: 40 });
  });

  it('counts a size rule by how far it is over the limit', () => {
    expect(overBy('File has too many lines (1835). Maximum allowed is 400.')).toBe(1435);
    expect(overBy("Function 'run' has a complexity of 22. Maximum allowed is 15.")).toBe(7);
    expect(overBy('Promises must be awaited.')).toBe(1);
  });
});

describe('ownership signatures (ADR 046)', () => {
  it('local-read-change-write (R-304): a write after a read of the same value from the same store in one function; not a carry, nor a method’s blind write beside a read', () => {
    const sig = SIGNATURES.filter((x) => x.id === 'local-read-change-write');
    const text = [
      'export async function setCollapsed(local, id) {', //  1
      '  const kept = new Set(await readLocal(local, COLLAPSED));', //  2
      '  await writeLocal(local, COLLAPSED, [...kept, id]);', //  3: hit
      '}', //  4
      'export const keep = (local, o) => o.oneAtATime(async () => {', //  5
      '  const others = (await readLocal(local, TYPING)) ?? [];', //  6
      '  await writeLocal(local, TYPING, others);', //  7: hit
      '});', //  8
      'export async function start(local, kept) {', //  9
      '  show(await readLocal(local, kept));', // 10
      '  return {', // 11
      '    async set(next) {', // 12
      '      await writeLocal(local, kept, next);', // 13: a method of its own
      '    },', // 14
      '  };', // 15
      '}', // 16
      'export async function carry(from, to) {', // 17
      '  const kept = await readLocal(from, THEME);', // 18
      '  if (kept !== undefined) await writeLocal(to, THEME, kept);', // 19: another store
      '  await writeLocal(from, SYNC, null);', // 20: another value
      '}', // 21
      'export async function take(local, o) {', // 22
      '  const gone = await o.oneAtATime(async () => {', // 23
      '    const kept = (await readLocal(local, TYPING)) ?? [];', // 24
      '    const open = kept.filter((e) => o.alive(e.window));', // 25: an arrow inside the line
      '    if (open.length < kept.length) await writeLocal(local, TYPING, open);', // 26: hit (review F4 of 6d31505)
      '  });', // 27
      '}', // 28
    ].join('\n');
    expect(scanFile('packages/core/src/x.ts', text, sig).hits.map((h) => h.line)).toEqual([3, 7, 26]);
  });

  it("apply only in scope, and never to the owner's own file", () => {
    expect(signaturesFor('packages/ui/src/x.ts', [sig])).toEqual([sig]);
    expect(signaturesFor('packages/core/src/plural.ts', [sig])).toEqual([]);
    expect(signaturesFor('scripts/x.ts', [sig])).toEqual([]);
    expect(signaturesFor('packages/ui/src/x.test.ts', [sig])).toEqual([]);
  });

  it('infra’s code, which a server runs, is held to the size limits and catch-to-fallback', async () => {
    const relay = 'infra/relay/relay.ts';
    expect(signaturesFor(relay, SIGNATURES).map((s) => s.id)).toContain('catch-to-fallback');
    const eslint = new ESLint({ cwd: REPO_ROOT, overrideConfigFile: 'eslint.arch.config.js' });
    const rules = ((await eslint.calculateConfigForFile(relay)) as { rules: Record<string, unknown> }).rules;
    expect(Object.keys(rules)).toEqual(expect.arrayContaining(['max-lines', 'max-lines-per-function', 'complexity']));
  });

  it('find a hit, unless a reasoned exception sits on the line or the line above', () => {
    const text = [
      "a = n === 1 ? '' : 's';",
      '// arch-exception(plural): a unit, not English',
      "b = n === 1 ? '' : 's';",
      "c = n === 1 ? '' : 's'; // arch-exception(plural):",
    ].join('\n');
    const r = scanFile('packages/ui/src/x.ts', text, [sig]);
    expect(r.hits.map((h) => h.line)).toEqual([1, 4]);
    expect(r.exceptions.map((h) => h.line)).toEqual([3]);
  });

  it('look in core test files only for the suppression rules, storage, the command context, the fixture date, a stored repeat, a done copy or a whole diagnostic log by hand, stacked and detached doc comments, test names, temporary folders, copying group-bys, capitalising by hand and a timeout written as a number, Evolu opened, another device’s signer, a comment stripped, the text size set by hand, a class declared in a source or a tsx child unbounded', () => {
    const ids = signaturesFor('packages/core/src/x.test.ts', SIGNATURES).map((s) => s.id);
    expect(ids.sort()).toEqual([
      'capitalised-by-hand',
      'command-context-by-hand',
      'comment-stripped-by-hand',
      'declare-class-in-source',
      'detached-doc-comment',
      'done-copy-by-hand',
      'evolu-opened-by-hand',
      'exception-without-reason',
      'fixture-date-literal',
      'hand-written-recurrence',
      'log-fake-by-hand',
      'other-device-literal',
      'quadratic-group',
      'stacked-doc-comment',
      'suppression-without-reason',
      'temp-dir-by-hand',
      'test-name-apostrophe',
      'test-storage',
      'test-timeout-literal',
      'title-size-by-hand',
      'tsx-child-unbounded',
    ]);
  });

  it('a done copy written by hand: a row or rows from elsewhere, a storedAs, a mutate or an upsert naming repeat_of; a read or a row for a pure function passes (R-451, review F5 of dc50eb3)', () => {
    const sig = SIGNATURES.filter((s) => s.id === 'done-copy-by-hand');
    const text = [
      "await writtenElsewhere(t, 'task', id, { repeat_of: s, repeat_date: d });",
      "await writtenElsewhere(t, ids.map((id) => ({ table: 'task' as const, id, values: { status: 'done', repeat_of: s } })));",
      "await storedAs(t, { status: 'done', repeat_of: s });",
      "await t.storage.mutate([{ type: 'upsert', table: 'task', id, values: { repeat_of: s } }]);",
      'expect(row).toMatchObject({ repeat_of: s });',
      "expect(chips({ status: 'done', repeat_of: 't1' })).toEqual([]);",
    ].join('\n');
    expect(scanFile('packages/core/src/x.test.ts', text, sig).hits.map((h) => h.line)).toEqual([1, 2, 3, 4]);
  });

  it('a date’s word mapped to its field by hand, in a record or a ternary; the catalogue’s map and a word alone pass (R-460)', () => {
    const sig = SIGNATURES.filter((s) => s.id === 'builtin-field-list');
    const text = [
      "const ANCHOR = { do: 'do_date', due: 'due_date', deadline: 'deadline' };",
      "const field = kind === 'do' ? 'do_date' : kind === 'due' ? 'due_date' : 'deadline';",
      "const field = w === 'deadline' ? 'deadline' : undefined;",
      'const field = DATE_FIELD_OF_WORD[kind];',
      "if (anchor === 'due') return;",
    ].join('\n');
    expect(scanFile('packages/core/src/x.ts', text, sig).hits.map((h) => h.line)).toEqual([1, 2, 3]);
  });

  it('a list of command ids: two or more, one, or written `as const`; not a type indexed by an id (R-134)', () => {
    const sig = SIGNATURES.filter((s) => s.id === 'command-id-list');
    const text = [
      "const ids = ['view.unpin', 'view.delete'];",
      "const ids = ['view.restoreTask' as const, 'view.delete'];",
      "const gone = ['view.delete'];",
      "const one = ['view.restoreTask' as const];",
      "type Edit = CommandArgs['property.update']['edit'];",
      "run('view.delete', {});",
      'const ids = d.viewCommands();',
    ].join('\n');
    expect(scanFile('apps/app/src/state/chrome.ts', text, sig).hits.map((h) => h.line)).toEqual([1, 2, 3, 4]);
  });

  it('a type’s stored name shown as it is, not its word: a hint, a label, a title, a template (R-135)', () => {
    const sig = SIGNATURES.filter((s) => s.id === 'type-word-list');
    const text = [
      '{ label: p.name, hint: x.type }',
      '{ title: prop.type, value: 1 }',
      '<span>{{ p.type }}</span>',
      'throw new CoreError(`from ${p.type} to ${to}`);',
      "hint: typeLabel(x.type, 'hint') }",
      "label: p.type === 'duration' ? a : b",
      '{{ b.typeText }}',
      '`${typeLabel(p.type)}`',
    ].join('\n');
    expect(scanFile('apps/app/src/state/pickers.ts', text, sig).hits.map((h) => h.line)).toEqual([1, 2, 3, 4]);
  });

  it('a value’s words written again: the rule editor’s old forms, and the readers’ own outside core (R-133, Q71)', () => {
    const sig = SIGNATURES.filter((s) => s.id === 'value-words');
    const text = [
      "const RULE_ERRORS = { number: 'Enter a number.' };",
      'duration: `Enter a duration: ${DURATION_EXAMPLE}`,',
      'error: `"${text}" is not an option of ${f.name}.`',
      "return { text: 'Not yes or no' };",
      'error: `“${t}” isn’t an option of ${f.label}`',
      'error: notAValueNote(f.type)',
      'error: notAnOption(text, f.label)',
      "error: 'Enter a value.'",
    ].join('\n');
    expect(scanFile('packages/ui/src/logic/editor.ts', text, sig).hits.map((h) => h.line)).toEqual([1, 2, 3, 4, 5]);
  });

  it('a key written out to formatKeys, as a literal or a key constant, not the declared key (ADR 165)', () => {
    const sig = SIGNATURES.filter((s) => s.id === 'key-written-out');
    const text = [
      "formatKeys('Escape', platform)",
      'formatKeys(`Mod+${k}`, platform)',
      'formatKeys(ESCAPE, d.platform)',
      'formatKeys(DRAG_KEYS.cancel.keys[0], d.platform)',
      'formatKeys(k.keys, platform)',
    ].join('\n');
    expect(scanFile('apps/app/src/drag.ts', text, sig).hits.map((h) => h.line)).toEqual([1, 2, 3]);
  });

  it('the store’s test-only members, read in product code in every form the app reaches its store by', () => {
    const sig = SIGNATURES.filter((s) => s.id === 'store-testing-in-product');
    const text = [
      'const v = store.testing.view.value;',
      ':id="store!.testing.view.value?.id"',
      'exposeTestReads(opened.adapter, store.value.testing.core);',
      'store.value?.testing.idle();',
      'const s = store()?.testing.view;',
      'followPage(s.testing);',
      'const t = store.state.testing;',
      'const u = stores.testing;',
    ].join('\n');
    expect(scanFile('apps/app/src/App.vue', text, sig).hits.map((h) => h.line)).toEqual([1, 2, 3, 4, 5, 6]);
  });

  it('a store action or an App handler that only runs a command: every form, not a menu handing over its chosen id (ADR 164)', () => {
    const sig = SIGNATURES.filter((s) => s.id === 'command-wrapper-action');
    const state = [
      "    exportData: () => d.run('data.export'),",
      "    pin: (id: string, pinned: boolean) => d.runControl(pinned ? 'view.pin' : 'view.unpin', { view: id }),",
      "    weekStart: (day: number) => d.runThen('settings.setWeekStart', { day }, {}),",
      "    open: async () => void d.run('x.y'),",
      "    rename: (n: string) => d.runThen('tag.rename', { n }, { field: (p) => (s.error = p) }),",
      "      await d.run('task.setProperty', { id, value }, p.target);",
      "  const saveRowEdit = (id: string, edit: Changed<RowEdit>): Promise<void> => run('task.rename', edit, on([id]));", // R-213
      '  const again = (id: CommandId, args: unknown) => run(id, args, asked.target);',
      '  const now = (): Target => pinTarget(state, d.view.value, d.listRows.value);',
      "  const week = (day: number) => runThen('settings.setWeekStart', { day }, {});",
      "  const label = (l: string) => runThen('settings.renameDevice', { l }, { field: (p) => (s.error = p) });", // its error under a field: that field's action
    ].join('\n');
    expect(scanFile('apps/app/src/state/x.ts', state, sig).hits.map((h) => h.line)).toEqual([1, 2, 3, 4, 7, 10]);
    const vue = [
      `      @open-selection="store.run('detail.open')"`,
      `        @tag="(t) => store!.run('tag.show', { tag: t })"`,
      `      @command="(id) => store!.run(id)"`,
      `      @down="list?.focus()"`,
    ].join('\n');
    expect(scanFile('apps/app/src/App.vue', vue, sig).hits.map((h) => h.line)).toEqual([1, 2]);
  });

  it('a git question by its exit status lives in scripts/lib, `show` with allowFail too (R-166, R-223)', () => {
    const sig = SIGNATURES.filter((s) => s.id === 'git-question-outside-lib');
    const text = [
      "const committed = (ref: string, path: string) => git(['show', `${ref}:${path}`], { cwd: repo, allowFail: true });",
      "      backlog: git(['show', `${range.head}:docs/backlog.md`], { cwd: repo, allowFail: true }) ?? '',",
      "const text = git(['show', `${sha}:${path}`], { cwd: repo });", // a failure throws: let through
      "const upstream = git(['rev-parse', '--abbrev-ref', '@{u}'], { allowFail: true });", // a value that may be unset: let through
    ].join('\n');
    expect(scanFile('scripts/review/check.ts', text, sig).hits.map((h) => h.line)).toEqual([1, 2]);
  });

  it('a script reads the repository from REPO_ROOT, a constant holding a relative path too (R-225, R-238)', () => {
    const sig = SIGNATURES.filter((s) => s.id === 'relative-path');
    const relative = [
      "const BASELINE = 'tests/perf/baseline.json';",
      'if (!existsSync(BASELINE)) {',
      "const tokens = readFileSync('packages/ui/tokens.css', 'utf8');",
      "execFileSync('npx', ['vite'], { cwd: 'apps/app' });",
    ].join('\n');
    expect(scanFile('scripts/example.ts', relative, sig).hits.map((h) => h.line)).toEqual([2, 3, 4]);
    const rooted = [
      "const BASELINE = join(REPO_ROOT, 'tests/perf/baseline.json');",
      'if (!existsSync(BASELINE)) {',
      "const text = readFileSync(join(REPO_ROOT, 'docs/x.md'), 'utf8');",
      'for (const f of readdirSync(dir)) {',
    ].join('\n');
    expect(scanFile('scripts/example.ts', rooted, sig).hits).toEqual([]);
  });

  it('a command reads the open view only through viewCommand, in every form (R-228)', () => {
    const sig = SIGNATURES.filter((s) => s.id === 'view-read-unchecked');
    const text = [
      "    run: (ctx) => undoable(ctx, 'Delete view', (tx) => deleteView(tx, ctx.core, { id: (ctx.view as View).id })),",
      "  add(onlyWhen((ctx) => ctx.view !== undefined, uiCommand('view.edit', 'Edit view…', undefined, (ctx) => ui(ctx).openViewEditor(ctx.view?.id ?? null))));",
      "  add(stays(onlyWhen((ctx) => ctx.view !== undefined && !!ctx.quick, uiCommand('x', 'X', undefined, run))));",
      '      made = await createTask(tx, ctx.core, schema, { ...input, viewId: ctx.view?.id });',
      "  add(viewCommand({ id: 'view.edit', title: 'Edit view…', run: (ctx) => ui(ctx).openViewEditor(ctx.view.id) }));",
    ].join('\n');
    expect(scanFile('packages/core/src/commands/views.ts', text, sig).hits.map((h) => h.line)).toEqual([1, 2, 3]);
  });

  it('the app and ui never call storage.query or storage.mutate, with or without type arguments (R-15)', () => {
    const sig = SIGNATURES.filter((s) => s.id === 'storage-outside-core');
    const text = [
      "await o.storage.query({ sql: 'SELECT 1', params: [] });",
      "await storage.query<{ n: number }>({ sql: 'SELECT 1', params: [] });",
      'await storage.mutate([]);',
      "await o.storage?.query({ sql: 'SELECT 1', params: [] });",
      'o.storage.onChange(changed);',
      "await localState.get('x');",
    ].join('\n');
    expect(scanFile('apps/app/src/x.ts', text, sig).hits.map((h) => h.line)).toEqual([1, 2, 3, 4]);
    expect(scanFile('packages/core/src/x.ts', text, sig).hits).toEqual([]);
  });

  it('an id is derived from a string only in ids.ts: called, optionally, passed, or Evolu’s own (R-55)', () => {
    const sig = SIGNATURES.filter((s) => s.id === 'id-formula');
    const text = [
      'const id = ctx.storage.idFromString(`task_tag:${task}:${tag}`);',
      'const id = storage?.idFromString(key);',
      'const ids = keys.map(storage.idFromString);',
      'const id = Evolu.createIdFromString(key);',
      'const id = taskTagId(ctx, task, tag); const fromString = 1; const idFromStrings = 2;',
    ].join('\n');
    expect(scanFile('packages/core/src/x.ts', text, sig).hits.map((h) => h.line)).toEqual([1, 2, 3, 4]);
    expect(scanFile('apps/app/src/x.ts', text, sig).hits.map((h) => h.line)).toEqual([1, 2, 3, 4]);
    expect(scanFile('packages/core/src/ids.ts', text, sig).hits).toEqual([]);
    expect(scanFile('packages/storage/src/evolu/adapter.ts', text, sig).hits).toEqual([]);
  });

  it('which properties are the default chips is decided only in view-chips.ts (ADR 100)', () => {
    const sig = SIGNATURES.filter((s) => s.id === 'default-chips');
    const text = [
      'const keys = s.properties.filter((p) => p.show_as_chip).map((p) => p.key);',
      'if (props.some(p => !p.show_as_chip)) return;',
      'const byDefault = defaultChips(props); const row = { show_as_chip: p.show_as_chip };',
    ].join('\n');
    expect(scanFile('apps/app/src/x.ts', text, sig).hits.map((h) => h.line)).toEqual([1, 2]);
    expect(scanFile('packages/core/src/view-chips.ts', text, sig).hits).toEqual([]);
  });

  it('a filter’s leaves are read by one walk, and SQL names are quoted by one function (R-08)', () => {
    const walk = SIGNATURES.filter((s) => s.id === 'filter-leaf-walk');
    const walks = [
      'if (isAll(f)) return f.all.flatMap(fieldsOf);',
      'return f.any.some((x) => mentions(x, tag));',
      'f.all.forEach(visit);',
      'return { all: f.all.map((x) => rewrite(x)) };', // a structural map is let through
      'const done = await Promise.all(jobs); rows.allSome(); x.any.length;',
    ].join('\n');
    expect(scanFile('packages/core/src/x.ts', walks, walk).hits.map((h) => h.line)).toEqual([1, 2, 3]);
    expect(scanFile('packages/filter/src/ast.ts', walks, walk).hits).toEqual([]);
    const quote = SIGNATURES.filter((s) => s.id === 'sql-ident-quote');
    const quotes = [
      'const ident = (name: string) => `"${name.replace(/"/g, \'""\')}"`;',
      'return `, "${col.replace(/"/g,\'""\')}" AS s${i}`;',
      "const text = s.replace(/'/g, \"''\"); const q = quoteIdent(col);",
    ].join('\n');
    expect(scanFile('packages/core/src/x.ts', quotes, quote).hits.map((h) => h.line)).toEqual([1, 2]);
    expect(scanFile('packages/filter/src/compile.ts', quotes, quote).hits).toEqual([]);
  });

  it('SQL names and string literals are quoted by one function each, by idiom or written into a template (R-71)', () => {
    const sig = SIGNATURES.filter((s) => s.id === 'sql-ident-quote' || s.id === 'sql-literal-quote');
    const text = [
      'const sql = `SELECT "${property.key}" FROM task_prop`;',
      "const literal = (s: string) => `'${s.replace(/'/g, \"''\")}'`;",
      "const sql = `WHERE property_id = '${id}'`;",
      "const sql = `WHEN '${o.id}' THEN 1`; const list = `IN ('${a}', '${b}')`;",
      'const q = quoteIdent(key); const v = quoteLiteral(id); const msg = `Unknown field "${name}".`;',
      "const sql = `SELECT r.id, '[]'${extra(rows)}`; const t = `It's ${n} tasks`;",
    ].join('\n');
    expect(scanFile('packages/core/src/x.ts', text, sig).hits.map((h) => h.line)).toEqual([1, 2, 3, 4]);
    expect(scanFile('packages/filter/src/compile.ts', text, sig).hits).toEqual([]);
  });

  it('a device label is never written out in product code: quoted, or as a device’s value (ADR 091)', () => {
    const sig = SIGNATURES.filter((s) => s.id === 'literal-device-label');
    const text = [
      "const device = params.get('device') ?? 'mac-studio';",
      "if (label === 'hermes') say();",
      'const ctx = createContext({ storage, device: "Mac", clock });',
      "if (by === 'repair') fixed();",
      'const ctx = { ...base, device: `x` };',
      'const device = await deviceLabel(local, platformName(ua, 0));',
      '<span class="repair" :title="hint" /> const ctx = { device: label }; // signed `repair`',
      "const devices = ['iphone']; const repairNote = 'x';",
      "export function formatDeadline(date: string, device: 'desktop' | 'phone' = 'desktop') {}",
      "if (label.startsWith('agent:')) mark();",
      'const label = `Agent:${name}`;',
      "const by = agentLabel(name); const prefix = AGENT_LABEL_PREFIX; const note = 'an agent: none';",
    ].join('\n');
    expect(scanFile('apps/app/src/x.vue', text, sig).hits.map((h) => h.line)).toEqual([1, 2, 3, 4, 5, 10, 11]);
    expect(scanFile('packages/core/src/x.ts', text, sig).hits.map((h) => h.line)).toEqual([1, 2, 3, 4, 5, 10, 11]);
    expect(scanFile('packages/core/src/app-info.ts', text, sig).hits).toEqual([]);
  });

  it('phrase-store: the recovery phrase is read or kept only in account-key.ts (ADR 140)', () => {
    const sig = SIGNATURES.filter((s) => s.id === 'phrase-store');
    const text = [
      "const mnemonic = localStorage.getItem('cinnabar:owner');",
      "await invoke('read_phrase', { origin });",
      'await invoke(`keep_phrase`, { origin, phrase });',
      "const phrase = await phrases.read(); localStorage.getItem('cinnabar:theme');",
      "const readPhrase = () => opened.mnemonic; // read_phrase is the shell's",
    ].join('\n');
    expect(scanFile('apps/app/src/storage.ts', text, sig).hits.map((h) => h.line)).toEqual([1, 2, 3]);
    expect(scanFile('apps/app/src/account-key.ts', text, sig).hits).toEqual([]);
  });

  it('task-address-literal: a task’s address written outside task-address.ts, as the scheme’s or as a path (absolute, relative, or in a regex literal); a comment, the scheme’s other keys, a word and other paths pass ([UI-124])', () => {
    const sig = SIGNATURES.filter((s) => s.id === 'task-address-literal');
    const text = [
      "const link = 'cinnabar://task/' + id;",
      'const web = `${origin}/task/${id}`;',
      "if (path.startsWith('/task/')) open(path);",
      "const relative = new URL('task/' + id, origin);",
      'const relativeTemplate = `task/${id}`;',
      'const read = /^\\/task\\/([^/]+)$/.exec(path);',
      "localStorage.getItem('cinnabar:owner'); // cinnabar://task/<id> opens it",
      "const words = 'That task is in the Trash'; const tasks = '/tasks';",
      "const others = ['subtask/', 'tasks/', 'task', /\\/tasks\\//];",
    ].join('\n');
    expect(scanFile('apps/app/src/state/addresses.ts', text, sig).hits.map((h) => h.line)).toEqual([1, 2, 3, 4, 5, 6]);
    expect(scanFile('packages/core/src/task-address.ts', text, sig).hits).toEqual([]);
  });

  it('project-links-read: the links file named by its name or by its constant outside its module and its reader', () => {
    const sig = SIGNATURES.filter((s) => s.id === 'project-links-read');
    const text = [
      "const links = JSON.parse(readFileSync(join(REPO_ROOT, 'project-links.json'), 'utf8'));",
      "const text = readFileSync(join(REPO_ROOT, LINKS_FILE), 'utf8');",
      'const { website } = projectLinks();',
    ].join('\n');
    expect(scanFile('scripts/release-agent.ts', text, sig).hits.map((h) => h.line)).toEqual([1, 2]);
    expect(scanFile('scripts/lib/build-info.ts', text, sig).hits).toEqual([]);
  });

  it('json-read-by-hand: a parse in a try, or one cast as it is read; a parse whose result is checked passes', () => {
    const sig = SIGNATURES.filter((s) => s.id === 'json-read-by-hand');
    const text = [
      "status: async () => JSON.parse(viaCommand(command, ['status', '--json']).out) as AgentStatus,",
      'const copy = <T>(v: T): T => JSON.parse(JSON.stringify(v)) as T;',
      'try {',
      '  return canonicalJson(JSON.parse(text));',
      '} catch {',
      '  return null;',
      '}',
      'const tree = JSON.parse(JSON.stringify(v));',
    ].join('\n');
    expect(scanFile('apps/agent/src/connect-run.ts', text, sig).hits.map((h) => h.line)).toEqual([1, 2, 4]);
  });

  it("changed-brand: a save's patch made anywhere but its three makers (ADR 138 decision 2, ADR 250 decision 17)", () => {
    const sig = SIGNATURES.filter((s) => s.id === 'changed-brand');
    const text = [
      "await run('view.save', { id, view: asChanged(draft) });",
      'const edits = drafts.map(asChanged);',
      'const view = draft as Changed<ViewPatch>;',
      'const edit = read<Changed<RowEdit>>(text);',
      'return asChanged<RowEdit>({ title });',
      "import { asChanged as mark, type Changed } from '@cinnabar/core';",
      'const make = asChanged;',
      'const view = <Changed<ViewPatch>>draft;',
      'const saveRowEdit = (id: string, edit: Changed<RowEdit>): Promise<void> => run(id, edit);',
      'const edit = (): Changed<RowEdit> | null => field.value?.rowEdit ?? null;',
      'async function f(): Promise<Changed<RowEdit>> { return e; } const r = ref<Changed<RowEdit> | null>(null);',
      "import { type Changed } from '@cinnabar/core'; type S = [edit: Changed<RowEdit>];",
      'export const hasChanged = 1; const x = wasChanged(y);',
      'const view = draft as ViewPatch & Changed<ViewPatch>;',
      'const view = draft as Readonly<ViewPatch> & ChangedBrand;',
      'type Saved = ViewPatch & Changed<ViewPatch>;',
    ].join('\n');
    const caught = [1, 2, 3, 4, 5, 6, 7, 8, 14, 15];
    expect(scanFile('apps/app/src/state/x.ts', text, sig).hits.map((h) => h.line)).toEqual(caught);
    expect(scanFile('packages/ui/src/components/X.vue', text, sig).hits.map((h) => h.line)).toEqual(caught);
    expect(scanFile('packages/core/src/commands/defaults.ts', text, sig).hits.map((h) => h.line)).toEqual(caught);
    expect(scanFile('packages/ui/src/logic/view-editor.ts', text, sig).hits).toEqual([]);
    expect(scanFile('packages/core/src/x.test.ts', text, sig).hits).toEqual([]);
  });

  it('prop-brand: a property id or key made from a string outside decoding and creation (B-01)', () => {
    const sig = SIGNATURES.filter((s) => s.id === 'prop-brand');
    const text = [
      'const p = propertyById(schema, asPropId(input.key));',
      "await run('property.update', { id: asPropKey(text), edit });",
      'const ids = rows.map(asPropId);',
      'const id = text as PropId;',
      'const p = await readSetting<PropId | typeof UNBOUND>(ctx, KEY);',
      'const keys = new Set<PropKey>(typed);',
      "import { asPropId, asPropKey, type PropId } from '@cinnabar/filter';",
      'const p = propertyById(schema, props.selectedId);',
      'export const asPropIdish = 1; const x = hasPropId(y);',
      'async function f(): Promise<PropId> { return p.id; }',
      'const props: PropId[] = []; let id!: PropId; type B = PropId | undefined;',
      'const state = { selectedProperty: null as PropId | null };',
      'const p = null as PropId;',
    ].join('\n');
    expect(scanFile('apps/app/src/state/x.ts', text, sig).hits.map((h) => h.line)).toEqual([1, 2, 3, 4, 5, 6, 13]);
    expect(scanFile('packages/ui/src/components/X.vue', text, sig).hits.map((h) => h.line)).toEqual([
      1, 2, 3, 4, 5, 6, 13,
    ]);
    expect(scanFile('packages/core/src/query.ts', text, sig).hits).toEqual([]);
    expect(scanFile('packages/core/src/x.test.ts', text, sig).hits).toEqual([]);
  });

  it('dev-hook-by-cast: a dev hook typed by a cast of its own, in the app or a test helper, but not through DevHooks (R-107)', () => {
    const sig = SIGNATURES.filter((x) => x.id === 'dev-hook-by-cast');
    const text = [
      'await page.evaluate(() => (window as unknown as { __holdQueue: () => Promise<void> }).__holdQueue());',
      '(window as unknown as { __cinnabar: AppStore }).__cinnabar = store;',
      'const w = window as unknown as { __mouse: string[] };',
      'await withHooks(page, (h) => h.__holdQueue());',
      'const devWindow = (): Partial<DevHooks> => window as unknown as Partial<DevHooks>;',
    ].join('\n');
    expect(scanFile('tests/e2e/support/queue.ts', text, sig).hits.map((h) => h.line)).toEqual([1, 2]);
    expect(scanFile('apps/app/src/App.vue', text, sig).hits.map((h) => h.line)).toEqual([1, 2]);
  });

  it('verify:fast’s pass lets through only an unused directive for a rule it leaves out; the full run checks it (R-121)', () => {
    const unused = (rule: string) => `Unused eslint-disable directive (no problems were reported from '${rule}').`;
    expect(leftOutDirective(unused('@typescript-eslint/no-floating-promises'), true)).toBe(true);
    expect(leftOutDirective(unused('@typescript-eslint/no-floating-promises'), false)).toBe(false);
    expect(leftOutDirective(unused('no-empty'), true)).toBe(false);
    expect(leftOutDirective('Parsing error: Unexpected token', true)).toBe(false);
  });

  it('dev-hook-by-cast names every hook DevHooks declares, so a new hook is covered (review F1 of cda347a)', () => {
    const dev = readFileSync(join(REPO_ROOT, 'apps/app/src/dev.ts'), 'utf8');
    const block = /export interface DevHooks \{([\s\S]*?)\n\}/.exec(dev)?.[1] ?? '';
    const hooks = [...block.matchAll(/^\s+(__\w+):/gm)].map((m) => m[1]);
    expect(hooks.length).toBeGreaterThan(0);
    const sig = SIGNATURES.find((x) => x.id === 'dev-hook-by-cast')!;
    for (const hook of hooks) expect(sig.pattern.test(`window as unknown as { ${hook}: unknown }`), hook).toBe(true);
  });

  it('e2e-landmark: a spec finds a landmark or the entry row through tests/e2e/support, never again by role or class (R-106)', () => {
    const sig = SIGNATURES.filter((x) => x.id === 'e2e-landmark');
    const text = [
      "const bar = page.getByRole('complementary', { name: 'Views' });",
      "await expect(page.getByRole('status')).toHaveText('Done');",
      "await expect(page.getByRole('heading', { level: 1 })).toHaveText('Inbox');",
      "const s = page.getByRole('region', { name: 'Settings' });",
      "const f = page.getByRole('form', { name: 'New view' });",
      "await expect(page.locator('.entry-input')).toBeFocused();",
      "const t = page.locator('header.header .subtitle');",
      "const h = page.locator('h1');",
      "await expect(sidebar(page)).toBeVisible(); await expect(screenTitle(help(page))).toHaveText('Help');",
      "const pane = page.getByRole('complementary', { name: 'Help: Filter syntax' });",
      "await expect(page.getByRole('heading', { level: 2 })).toHaveText('Data');",
      "const e = page.getByRole('region', { name: 'Edit property' });",
    ].join('\n');
    expect(scanFile('tests/e2e/x.spec.ts', text, sig).hits.map((h) => h.line)).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
    expect(scanFile('tests/e2e/support/landmarks.ts', text, sig).hits).toEqual([]);
  });

  it('e2e-screen-open: a spec opens a view or screen through the openers, in each form it was written (a click, a key, the phone’s tap), one-line or broken by the formatter', () => {
    const sig = SIGNATURES.filter((x) => x.id === 'e2e-screen-open');
    const text = [
      'await page.keyboard.press(`${mod}+7`); // All tasks',
      'await page.keyboard.press(`${mod}+,`);',
      'await trashIcon(page).click();',
      "await sidebar(page).getByRole('button', { name: 'Help' }).click();",
      "await page.getByRole('button', { name: 'Settings' }).click();",
      "await sidebar(page).getByRole('button', { name: /^Today/ }).click();",
      'await sidebar(page)',
      "  .getByRole('button', { name: /^Upcoming/ })",
      '  .click();',
      "await sidebar(page).getByRole('button', { name: 'Settings' }).tap();",
      "await views.getByRole('button', { name: /^Anytime/ }).tap();",
      "await sidebar(page).getByRole('button', { name: /^Today/ }).first().tap();",
      "await page.getByRole('button', { name: 'Today' }).click();",
      'await sidebar(page).locator(\'[title^="High energy"]\').click();',
      "await page.getByRole('button', { name: 'Close help' }).tap();",
      'await page.keyboard.press(`${mod}+k`);',
      "await sidebar(page)\n  .getByRole('button', { name: /^Upcoming/ })\n  .click({ button: 'right' });",
      "await expect(sidebar(page).getByRole('button', { name: /^Today/ })).toContainText('11');",
      "await openView(page, 'Today');",
      "await page.keyboard.press('?'); // Keyboard shortcuts",
      "await openHelp(page, 'key');",
      "await field.press('?'); // typed into a field",
    ].join('\n');
    expect(scanFile('tests/e2e/x.spec.ts', text, sig).hits.map((h) => h.line)).toEqual([
      1, 2, 3, 4, 5, 6, 7, 10, 11, 12, 13, 14, 22,
    ]);
    expect(scanFile('tests/e2e/support/screens.ts', text, sig).hits).toEqual([]);
  });

  it('e2e-screen-open: every built-in view’s button, by its catalogue’s name, a name’s start or the whole name', () => {
    const sig = SIGNATURES.filter((x) => x.id === 'e2e-screen-open');
    for (const { name } of BUILTIN_VIEWS)
      for (const line of [
        `await sidebar(page).getByRole('button', { name: /^${name}/ }).click();`,
        `await page.getByRole('button', { name: '${name}' }).tap();`,
      ])
        expect(scanFile('tests/e2e/x.spec.ts', line, sig).hits, line).not.toEqual([]);
  });

  it('comment-stripped-by-hand: a block or a line comment removed by a regex, in a test or a script; the owner and a regex that only names a comment pass', () => {
    const sig = SIGNATURES.filter((x) => x.id === 'comment-stripped-by-hand');
    const text = [
      "  const code = headers.replace(/\\/\\*[\\s\\S]*?\\*\\//g, '');",
      "      [...css.replace(/\\/\\*[\\s\\S]*?\\*\\//g, '').matchAll(/x/g)]",
      "  const code = text.replace(/\\/\\/.*$/gm, '');",
      "  const code = codeOf('headers.h', headers);",
      'const isComment = (trimmed: string): boolean => /^(\\/\\/|\\/\\*|\\*|<!--)/.test(trimmed);',
      "      const gap = source.slice(a, b).replace(/<!--[\\s\\S]*?-->/g, '');",
    ].join('\n');
    expect(scanFile('tests/integration/x.test.ts', text, sig).hits.map((h) => h.line)).toEqual([1, 2, 3]);
    expect(scanFile('packages/ui/src/logic/x.test.ts', text, sig).hits.map((h) => h.line)).toEqual([1, 2, 3]);
    expect(scanFile('scripts/lib/comments.ts', text, sig).hits).toEqual([]);
  });

  it('hide-time-copy: a time of the hide kept, or a length worked out from one, outside the page’s life; a hide’s moment used as itself passes', () => {
    const sig = SIGNATURES.filter((x) => x.id === 'hide-time-copy');
    const text = [
      '    hiddenAt = now();',
      '    hiddenAt ??= o.now();',
      '    hiddenAt = timerNow();',
      '    hiddenMs: t.hiddenAt === null ? null : Math.max(0, t.shownAt - t.hiddenAt),',
      '    return hidden && at !== null ? o.now() - o.hiddenAt : 0;',
      '  return { hiddenAfter: (at) => changes.find((c) => c.at > at)?.at ?? null };',
      '    const at = o.hiddenAt();',
      '          samples[hop].push({ at: sent - shownAt, ms: Math.max(0, o.hiddenAt - sent), cut: true });',
    ].join('\n');
    expect(scanFile('apps/app/src/resume-probe.ts', text, sig).hits.map((h) => h.line)).toEqual([1, 2, 3, 4, 5]);
    expect(scanFile('apps/app/src/page-life.ts', text, sig).hits).toEqual([]);
  });

  it('log-detail-brand: a whole line made outside core (its maker named, a cast to it), as a detail is; a line of core’s passes', () => {
    const sig = SIGNATURES.filter((x) => x.id === 'log-detail-brand');
    const text = [
      "    shell.log(logLine('failed', d));",
      "    held.write(heldLine('error', 'k', d));",
      "    shell.log({ step: 'trace', detail } as LogLine);",
      '    held.write(<HeldLine>x);',
      '    shell.note(logLines.failed(failureKind(error)));',
      '    held.write(errorLine(where, kind));',
    ].join('\n');
    expect(scanFile('apps/app/src/state/wakes.ts', text, sig).hits.map((h) => h.line)).toEqual([1, 2, 3, 4]);
    expect(scanFile('packages/core/src/log-lines.ts', text, sig).hits).toEqual([]);
  });

  it('hide-time-copy: the hidden time read to judge a showing, outside the job measure; passed on as a value, or a definition, passes', () => {
    const sig = SIGNATURES.filter((x) => x.id === 'hide-time-copy');
    const text = [
      '  if (o.hiddenTotalMs() > 0) return write(null);',
      '      const hidden = d.hiddenTotalMs();',
      '    hiddenTotalMs: props.life.hiddenTotalMs, // a job’s hidden time',
      '    hiddenTotalMs: () => hiddenBeforeMs + thisHideMs(),',
    ].join('\n');
    expect(scanFile('apps/app/src/store-start.ts', text, sig).hits.map((h) => h.line)).toEqual([1, 2]);
    expect(scanFile('apps/app/src/job-measure.ts', text, sig).hits).toEqual([]);
  });

  it('hide-listener: a listener of the hide outside those that act on it; a showing’s own answer passes', () => {
    const sig = SIGNATURES.filter((x) => x.id === 'hide-listener');
    const text = [
      '  life.onHidden(() => {',
      '  d.life.onHidden(() => (hides += 1));',
      '  props.life.onHidden(s.pageHidden);',
      '      if (showing.hiddenAgainAt() !== null) return;',
      '  onHidden: (listener) => void hidden.push(listener),',
    ].join('\n');
    expect(scanFile('apps/app/src/follow-showings.ts', text, sig).hits.map((h) => h.line)).toEqual([1, 2, 3]);
    expect(scanFile('apps/app/src/stuck-reload.ts', text, sig).hits).toEqual([]);
  });

  it('tree-walk: a recursive walk written by hand, but not one built by walkDown, walkUp or tasks_v, nor a one-level join (R-09)', () => {
    const sig = SIGNATURES.filter((s) => s.id === 'tree-walk');
    const text = [
      "sql: `WITH RECURSIVE ${walkDown('sub', 'SELECT id AS root, id FROM task WHERE id = ?', live)}",
      'const sql = `WITH RECURSIVE ${tasksViewCtes(properties, options)}`;',
      "sql: `WITH RECURSIVE ${openBelowCte('id = ?')} SELECT id FROM open_below`,",
      '`WITH RECURSIVE ${belowWalk(roots)} SELECT below.root AS id',
      'SELECT t.id FROM task t LEFT JOIN task p ON p.id = t.parent_id',
      'UNION SELECT a, b FROM x',
      'sql: `WITH RECURSIVE sub(id) AS (SELECT id FROM task WHERE parent_id = ?',
      'UNION SELECT t.id FROM task t JOIN sub ON t.parent_id = sub.id',
      'UNION ALL SELECT t.id, t.parent_id FROM up JOIN task t ON t.id = up.parent_id',
      'sql: `WITH RECURSIVE', // a walk laid out over the lines after it
    ].join('\n');
    expect(scanFile('packages/core/src/x.ts', text, sig).hits.map((h) => h.line)).toEqual([7, 8, 9, 10]);
    expect(scanFile('packages/core/src/tree.ts', text, sig).hits).toEqual([]);
  });

  it("done-copy-read-by-hand: a done copy told by repeat_of's type, in SQL or in code, but not through its owner", () => {
    const sig = SIGNATURES.filter((s) => s.id === 'done-copy-read-by-hand');
    const text = [
      "count(*) FILTER (WHERE done AND typeof(t.repeat_of) IS NOT 'text') AS done",
      "WHERE typeof(repeat_of) = 'text'",
      "const copy = typeof r.repeat_of === 'string';",
      "if (typeof row.repeat_of !== 'string') return null;",
      "count(*) FILTER (WHERE done AND NOT (${isCopySql('t')})) AS done",
      'const copy = isCopyRow(r);',
    ].join('\n');
    expect(scanFile('packages/core/src/x.ts', text, sig).hits.map((h) => h.line)).toEqual([1, 2, 3, 4]);
    expect(scanFile('packages/core/src/done-copy-read.ts', text, sig).hits).toEqual([]);
  });

  it("refusal-by-key: a refusal told by a `kind` key being there, alone, in a compound test or double-quoted; the result's own kind and another key's `in` pass ([AGENT-27])", () => {
    const sig = SIGNATURES.filter((s) => s.id === 'refusal-by-key');
    const text = [
      "  if ('kind' in task) return task;",
      "    count(typeof result === 'object' && result !== null && 'kind' in result && result.kind === 'refused');",
      '  if ("kind" in out) throw new Refused(out);',
      "  if (stop?.kind === 'refused') return stop;",
      "  if ('problem' in read) return read;",
      "  const ceiling = 'ceiling' in r ? r.ceiling : null;",
      'const isRefusal = (x: unknown) => (x as { kind?: unknown }).kind === "refused";',
    ].join('\n');
    expect(scanFile('packages/core/src/agent/steps/create-task.ts', text, sig).hits.map((h) => h.line)).toEqual([
      1, 2, 3,
    ]);
    expect(scanFile('tests/chaos/kit.ts', text, sig).hits.map((h) => h.line)).toEqual([1, 2, 3]);
    expect(scanFile('apps/agent/src/connect-run.ts', text, sig).hits.map((h) => h.line)).toEqual([1, 2, 3]);
  });

  it('hand-written-plural: a suffix, a whole word or a count written into text, but not plural() or an unrelated ternary (R-13)', () => {
    const sig = SIGNATURES.filter((s) => s.id === 'hand-written-plural');
    const text = [
      "const label = `${plural(n, 'task', 'tasks')} selected`;",
      "const count = `${shown} of ${plural(of, 'task', 'tasks')}`;",
      "return row.isDeleted === 1 ? 'trash' : 'live';",
      "const kind = j % 2 === 1 ? 'key' : 'text';",
      '<div v-if="moreCount" class="more">+ {{ moreCount }} more</div>',
      'const width = `${n}px`; const name = `${table}_v`;',
      "const s = n === 1 ? '' : 's';",
      "const w = n === 1 ? 'task' : 'tasks';",
      'const w = n !== 1 ? "items" : "item";',
      'const text = `${changed.length} tasks moved`;',
      '<h2>{{ count }} tasks selected</h2>',
      'warn(`Settled ${rows.length} task rows`);',
    ].join('\n');
    expect(scanFile('packages/ui/src/components/X.vue', text, sig).hits.map((h) => h.line)).toEqual([
      7, 8, 9, 10, 11, 12,
    ]);
    expect(scanFile('packages/core/src/plural.ts', text, sig).hits).toEqual([]);
  });

  it('the app and ui never read an own or source column: by name, built, quoted, or through filter’s column names (ADR 075, R-59)', () => {
    const sig = SIGNATURES.filter((s) => s.id === 'own-column-in-ui');
    const text = [
      'if (task.someday__own === true) on();',
      'const d = task[`${key}__own`];',
      "const v = row['priority__own'];",
      'const from = t[`${f}__from`];',
      'const from = t[fromColumn(f)]; const own = t[ownColumn(f)];',
      'const own = ownValues(task, schema); const { fields } = inheritedFrom(task, schema);',
      'if (holdsOwn(own, field)) keep(); const owner = 1; const __ownerId = 2; const fromDate = 3; const __fromX = 4;',
    ].join('\n');
    expect(scanFile('packages/ui/src/x.ts', text, sig).hits.map((h) => h.line)).toEqual([1, 2, 3, 4, 5]);
    expect(scanFile('apps/app/src/x.vue', text, sig).hits.map((h) => h.line)).toEqual([1, 2, 3, 4, 5]);
    expect(scanFile('packages/core/src/x.ts', text, sig).hits).toEqual([]);
  });

  it('plain character order is written only by ordinal: a comparator by hand is caught, a sort through it or a numeric one is not (R-60)', () => {
    const sig = SIGNATURES.filter((s) => s.id === 'hand-written-ordinal');
    const text = [
      'items.sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));',
      'rows.sort((a, b) => (a.id < b.id ? -1 : 1));',
      'const c = a.task < b.task\n  ? -1\n  : 1;',
      'items.sort((a, b) => ordinal(a.id, b.id)); items.sort((a, b) => (a.id > b.id ? 1 : -1));',
      'items.sort((a, b) => a.rank - b.rank); const i = list.indexOf(x) === -1 ? 0 : 1;',
      'const j = at === null ? -1 : items.indexOf(at); const d = (next?.depth ?? -1) > depth; const s = desc ? -1 : 1;',
    ].join('\n');
    expect(scanFile('packages/core/src/x.ts', text, sig).hits.map((h) => h.line)).toEqual([1, 2, 4, 6]);
    expect(scanFile('packages/filter/src/text-order.ts', text, sig).hits).toEqual([]);
  });

  it('text for screen readers only is the one class: a hand-written rule or Reka’s VisuallyHidden is caught (R-65)', () => {
    const sig = SIGNATURES.filter((s) => s.id === 'visually-hidden-by-hand');
    const text = [
      '.sr-only { position: absolute; clip-path: inset(50%); }',
      '.hidden { clip: rect(0 0 0 0); }',
      "import { DialogTitle, VisuallyHidden } from 'reka-ui';",
      '<span class="visually-hidden">{{ label }}</span> <img style="clip-path: inset(10%)">',
    ].join('\n');
    expect(scanFile('packages/ui/src/components/X.vue', text, sig).hits.map((h) => h.line)).toEqual([1, 2, 3]);
  });

  it('a type’s words are one list: another map writing a type’s name is caught, other per-type words are not (R-62)', () => {
    const sig = SIGNATURES.filter((s) => s.id === 'type-word-list');
    const text = [
      "  date: 'date', tags: 'tags', yes: 'yes', boolean: 'yes/no', select: 'select', multi_select: 'multi-select',", // quick entry's old KIND
      "  number: 'number', duration: 'duration', text: 'text', long_text: 'text', url: 'url',",
      "const TYPES = { boolean: 'Checkbox', long_text: 'Long text' };",
      "  select: 'one of its options', multi_select: 'one of its options', boolean: 'yes or no',", // what a value needs: other words
      "if (type === 'multi_select' || type === 'long_text') wide(); const label = typeLabel(p.type, 'hint');",
    ].join('\n');
    expect(scanFile('packages/ui/src/logic/x.ts', text, sig).hits.map((h) => h.line)).toEqual([1, 3]);
    expect(scanFile('packages/filter/src/fields.ts', text, sig).hits).toEqual([]);
  });

  it('the duration example and the “Not a …” words are written only in core’s values module (R-63)', () => {
    const sig = SIGNATURES.filter((s) => s.id === 'value-words');
    const text = [
      "placeholder: prop.type === 'duration' ? '15m, 1h 30m…' : prop.name,",
      "{{ field.type === 'duration' ? 'Not a duration: 15m, 1h 30m…' : 'Not a number' }}",
      "const label = `Not a ${kind}`; const e = 'needs a duration such as 45m or 1h 30m';",
      "const none = 'Not a value it can hold';",
      "placeholder: DURATION_EXAMPLE, note: notAValueNote(field.type), display: '1h 30m'",
    ].join('\n');
    expect(scanFile('apps/app/src/state/x.ts', text, sig).hits.map((h) => h.line)).toEqual([1, 2, 3, 4]);
    expect(scanFile('packages/core/src/values.ts', text, sig).hits).toEqual([]);
  });

  it('the doc-comment rules read a regex literal as the stripper does: a /* inside one opens no comment, so a doc comment after it is read', () => {
    const sig = SIGNATURES.filter((s) => s.id === 'detached-doc-comment');
    // the regex's `/*` once opened a comment that the doc comment's `*/` closed, so the detached code went unseen
    const code = ['run();', 'const o = /[/*]x/;', '/** A comment. */', '', 'export const x = 1;'].join('\n');
    expect(scanFile('packages/core/src/x.ts', code, sig).hits.map((h) => h.line)).toEqual([5]);
  });

  it('another device’s signer is caught as a literal and as a signed table derived from the schema, and core’s names pass', () => {
    const sig = SIGNATURES.filter((s) => s.id === 'other-device-literal');
    const text = [
      "      const signed = signers.includes(table) ? { updated_by: 'other-device' } : {};",
      "  const signers = Object.keys(SCHEMA).filter((table) => 'updated_by' in SCHEMA[table as keyof typeof SCHEMA]);",
      '  const signers = SYNCED_TABLES.filter(isSigned); const by = { updated_by: OTHER_DEVICE };',
    ].join('\n');
    expect(scanFile('tests/e2e/support/device.ts', text, sig).hits.map((h) => h.line)).toEqual([1, 2]);
    expect(scanFile('packages/core/src/tables.test.ts', text, sig).hits).toEqual([]);
  });

  it('the browser’s drag and drop is caught in each form outside the chip chooser, and a word "drop" passes', () => {
    const sig = SIGNATURES.filter((s) => s.id === 'html5-drag');
    const text = [
      '          draggable="true"',
      '          @dragstart="dragged = p.key"',
      '          @dragover.prevent',
      '          @drop.prevent="dropChip(p.key)"',
      "    el.addEventListener('drop', onDrop);",
      '          @pointerdown="press.down(item, $event)" @click="run(\'drop\')" :data-kind="\'drop\'"',
    ].join('\n');
    expect(scanFile('packages/ui/src/components/Sidebar.vue', text, sig).hits.map((h) => h.line)).toEqual([
      1, 2, 3, 4, 5,
    ]);
    expect(scanFile('packages/ui/src/components/ChipChooser.vue', text, sig).hits).toEqual([]);
  });

  it('weekday names are written only in filter’s dates: a list, a map over them or a name by index, short or whole, is caught', () => {
    const sig = SIGNATURES.filter((s) => s.id === 'weekday-names');
    const text = [
      "const DAYS = ['Mon', 'Tue', 'Wed'];",
      'const DAYS = WEEKDAY_NAMES.map((d) => d.slice(0, 3));',
      'const WORDS = new Map(WEEKDAY_NAMES.flatMap((n, i) => [[n.toLowerCase(), i]]));',
      'const dayName = (d: Weekday): string => (WEEKDAY_NAMES[WEEKDAYS.indexOf(d)] as string).slice(0, 3);',
      'const head = `${WEEKDAY_NAMES[i]}, ${d}`;',
      'export const dayName = (d: Weekday): string => SHORT_WEEKDAY_NAMES[isoDayOf(d) - 1] as string;',
      'const day = (SHORT_WEEKDAY_NAMES[rel.weekday - 1] as string).toLowerCase();',
      'const ws = SHORT_WEEKDAY_NAMES.map((n) => n.toLowerCase());',
      'const day = shortWeekday(date); const head = `${weekdayName(today)}, ${d}`; const short = shortWeekdayOf(i); const n = weekdayNamed(w);',
      '<option v-for="(d, i) in WEEKDAY_NAMES" :key="d" :value="i + 1">{{ d }}</option>',
    ].join('\n');
    expect(scanFile('packages/ui/src/logic/x.ts', text, sig).hits.map((h) => h.line)).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
    expect(scanFile('packages/filter/src/dates.ts', text, sig).hits).toEqual([]);
  });

  it('a date’s parts are read and a weekday’s code converted only by their owners, in every form (R-408, R-409)', () => {
    const parts = SIGNATURES.filter((s) => s.id === 'date-parts-by-hand');
    const partsText = [
      "const [y, m, d] = today.split('-').map(Number) as [number, number, number];",
      'const month = Number(day.slice(5, 7));',
      'const dd = Number(day.slice(8));',
      'const iso = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;',
      'const y = Number(d.slice(0, 4)); const d2 = parseInt(d.slice(8, 10), 10);',
      'const year = +today.slice(0, 4);',
      "const { y, m, day } = dateParts(start); const rest = id.slice(8); const code = 'keys:x'.slice(5, 9); const n = Number(text.slice(1)); const k = `${a}-${b}`;",
    ].join('\n');
    expect(scanFile('packages/core/src/x.ts', partsText, parts).hits.map((h) => h.line)).toEqual([1, 2, 3, 4, 5, 6]);
    expect(scanFile('packages/filter/src/dates.ts', partsText, parts).hits).toEqual([]);
    const codes = SIGNATURES.filter((s) => s.id === 'weekday-code-by-hand');
    const codeText = [
      'const iso = WEEKDAYS.indexOf(d) + 1;',
      'const code = WEEKDAYS[n - 1];',
      'const i = WEEKDAYS.findIndex((w) => w === d); const last = WEEKDAYS.at(-1);',
      'const n = isoDayOf(code); const name = SHORT_WEEKDAY_NAMES[i]; const all = WEEKDAY_NAMES[i]; const w = WORKDAYS[0];',
    ].join('\n');
    expect(scanFile('packages/core/src/repeat-phrase.ts', codeText, codes).hits.map((h) => h.line)).toEqual([1, 2, 3]);
    expect(scanFile('packages/core/src/repeat-rule.ts', codeText, codes).hits).toEqual([]);
  });

  it('month names are written only in filter’s dates: a list, a map over them or a name by index, short or whole, is caught', () => {
    const sig = SIGNATURES.filter((s) => s.id === 'month-names');
    const text = [
      "const MONTHS = ['Jan', 'Feb', 'Mar'];",
      'const MONTHS = MONTH_NAMES.map((m) => m.slice(0, 3));',
      'const WORDS = new Map(MONTH_NAMES.flatMap((n, i) => [[n.toLowerCase(), i + 1]]));',
      'const monthName = (m: number): string => (MONTH_NAMES[m - 1] as string).slice(0, 3);',
      'return `${weekdayName(today)}, ${d.day} ${MONTH_NAMES[d.m - 1]}`;',
      '? `Years without a 5th ${name} in ${SHORT_MONTH_NAMES[rule.month - 1]} are skipped.`',
      'const ms = SHORT_MONTH_NAMES.map((n) => n.toLowerCase());',
      'const long = monthNameOf(d.m); const short = shortMonthOf(d.m); const m = monthNamed(w); const t = dayMonthText(m, 3);',
      '<option v-for="(name, i) in MONTH_NAMES" :key="name" :value="i + 1">{{ name }}</option>',
    ].join('\n');
    expect(scanFile('packages/ui/src/logic/x.ts', text, sig).hits.map((h) => h.line)).toEqual([1, 2, 3, 4, 5, 6, 7]);
    expect(scanFile('packages/filter/src/dates.ts', text, sig).hits).toEqual([]);
  });

  it('a written-out key and a destroying command are read by their one owner each', () => {
    const sig = SIGNATURES.filter((s) => s.id === 'key-or-danger-by-hand');
    const text = [
      "provide(KEY_OF, (id) => (id.startsWith('keys:') ? formatKeys(id.slice(5), p) : keyOf(id)));",
      'app.provide(DANGER_OF, (id: string) => registry.get(id)?.danger === true);',
      'provide(KEY_OF, keyOfFor((id) => store.keyOf(id), platform)); const red = registry.dangerOf(id); const d = { danger: true };',
    ].join('\n');
    expect(scanFile('apps/app/src/App.vue', text, sig).hits.map((h) => h.line)).toEqual([1, 2]);
    expect(scanFile('packages/ui/src/logic/key-hints.ts', text.split('\n')[0] as string, sig).hits).toEqual([]);
  });

  it('the app and ui never name a core write: called, with type arguments, optionally, imported or passed (ADR 075)', () => {
    const sig = SIGNATURES.filter((s) => s.id === 'core-write-in-ui');
    const text = [
      'await editTaskInRowTx(tx, ctx, schema, id, edit);',
      'await inTx(ctx, (tx) => work(tx));',
      'await core.setTagsTx<string>(tx, ctx, id, []);',
      "import { setFlagTx } from '@cinnabar/core';",
      'const write = maybe?.createTaskTx;',
      "import type { Tx } from '@cinnabar/core';",
      'const preview = previewRowEdit(own, { values });',
      'const ctx = context(target); const TxCount = 1; tx.update(x);',
    ].join('\n');
    expect(scanFile('packages/ui/src/x.vue', text, sig).hits.map((h) => h.line)).toEqual([1, 2, 3, 4, 5]);
    expect(scanFile('apps/app/src/x.ts', text, sig).hits.map((h) => h.line)).toEqual([1, 2, 3, 4, 5]);
    expect(scanFile('packages/core/src/x.ts', text, sig).hits).toEqual([]);
  });

  it('commands call core operations, not …Tx writes (ADR 077)', () => {
    const sig = SIGNATURES.filter((s) => s.id === 'tx-call-in-command');
    const text = [
      'await deleteTaskTx(tx, ctx.core, id);',
      '(tx) => setTagsTx (tx, ctx.core, id, tags)',
      "import { createTaskTx, setFlagTx } from '../tasks';",
      'await inTx(ctx.core, (tx) => work(tx));',
      'made = await createTask(tx, ctx.core, schema, input);',
      'const TxCount = 1; undo.update(x); ctx.tx;',
      "(tx) => tx.update('view', id, { pinned: 0 })", // a row written directly, around every operation (ADR 077 unit e2)
      'tx.upsertKnown(table, id, values, row);',
    ].join('\n');
    expect(scanFile('packages/core/src/commands/defaults.ts', text, sig).hits.map((h) => h.line)).toEqual([1, 2, 7, 8]);
    expect(scanFile('packages/core/src/operations/tasks.ts', text, sig).hits).toEqual([]);
    expect(signaturesFor('packages/core/src/commands/defaults.test.ts', sig)).toEqual([]);
  });

  it('each signature has its own id, so a second guard for a rule fails here instead of counting twice (R-14)', () => {
    const ids = SIGNATURES.map((s) => s.id);
    expect(ids.filter((id, i) => ids.indexOf(id) !== i)).toEqual([]);
  });

  it('e2e-wait-literal: an end-to-end wait is named, never a number (R-14)', () => {
    const sig = SIGNATURES.filter((s) => s.id === 'e2e-wait-literal');
    const text = [
      'await page.waitForTimeout(700);',
      'await page.waitForTimeout( 1_600 );',
      'await page.waitForTimeout(',
      '  700,',
      'await new Promise((r) => setTimeout(r, 500));', // caught: 1, 2, 3, 5
      'await page.waitForTimeout(pastDoubleClick());',
      'await page.waitForTimeout(',
      '  pastDoubleClick(),',
      'await page.waitForTimeout(LINGER * 2);',
      'await page.waitForTimeout(scaledMs(SYNC_ATTEMPT_MS));',
      'await expect(x).toHaveCount(0, { timeout: 5000 });',
      'setTimeout(r, 0);', // let through
    ].join('\n');
    expect(scanFile('tests/e2e/x.spec.ts', text, sig).hits.map((h) => h.line)).toEqual([1, 2, 3, 5]);
    expect(signaturesFor('tests/e2e/support/timing.ts', sig)).toEqual([]);
  });

  it('command-context-by-hand: a test builds its command context with commandContext() (R-197)', () => {
    const sig = SIGNATURES.filter((s) => s.id === 'command-context-by-hand');
    const text = [
      'const ctx = { core: t.ctx, undo, selection: [], editing: false, loaded: NOTHING_LOADED, schema };',
      'const c = { core, undo, selection, editing: false, ui, loaded: NOTHING_LOADED };',
      'const c = { core, editing: false, view: await getView(t.ctx, id), loaded: NOTHING_LOADED };',
      'const c = { loaded: NOTHING_LOADED, ui: recorder, editing: false, core };', // caught
      'const { ctx, calls } = commandContext(t, { undo });',
      'const none = { ...on, loaded: NOTHING_LOADED };',
      'expect(state.editing).toBe(false);', // let through
    ].join('\n');
    expect(scanFile('packages/core/src/x.test.ts', text, sig).hits.map((h) => h.line)).toEqual([1, 2, 3, 4]);
    expect(scanFile('tests/sync/x.test.ts', text, sig).hits.map((h) => h.line)).toEqual([1, 2, 3, 4]);
    expect(scanFile('packages/core/src/testing.ts', text, sig).hits).toEqual([]);
  });

  it('e2e-app-url: a spec puts the dev hooks in the URL only through openApp (R-193)', () => {
    const sig = SIGNATURES.filter((s) => s.id === 'e2e-app-url');
    const text = [
      'await page.goto(`${APP}&linger=${lingerMs(3000)}`);',
      'await page.goto(`${EMPTY_APP}&lostGrace=500`);',
      "await page.goto(APP + '&dblclick=100');",
      "await page.goto('/?seed=fixture&today=2026-01-01');",
      "await page.goto('/?seed=large');", // caught
      'await openApp(page, { linger: lingerMs(3000) });',
      'await page.goto(APP);',
      'await page.goto(`${ORIGIN}${EMPTY_APP}`);',
      "test('[DATA-03] with ?today=, a new task is created on that day', async () => {});", // let through
    ].join('\n');
    expect(scanFile('tests/e2e/x.spec.ts', text, sig).hits.map((h) => h.line)).toEqual([1, 2, 3, 4, 5]);
    expect(signaturesFor('tests/e2e/support/fixtures.ts', sig)).toEqual([]);
  });

  it('E2E specs read through storedTask and write only through syncedChange (ADR 049)', () => {
    const sig = SIGNATURES.filter((s) => s.id === 'e2e-storage');
    const text =
      "await storage.query({ sql: 'SELECT 1', params: [] });\nawait storage.mutate([]);\nawait storedTask(page, 'x');\nawait storage?.query({ sql: 'SELECT 1', params: [] });";
    expect(scanFile('tests/e2e/x.spec.ts', text, sig).hits.map((h) => h.line)).toEqual([1, 2, 4]);
    expect(signaturesFor('tests/e2e/support/device.ts', sig)).toEqual([]);
  });

  it('a page lifecycle listener outside page-life.ts, in every form: an event name, a handler property, the visibility read (R-298)', () => {
    const sig = SIGNATURES.filter((s) => s.id === 'page-life-listener');
    const text = [
      "document.addEventListener('visibilitychange', check);",
      'window.addEventListener("pagehide", save);',
      "addEventListener('pageshow', reload);",
      'document.onvisibilitychange = check;',
      'window.onpagehide = save;',
      "if (document.visibilityState === 'visible') tick.check();",
      'onShown(() => tick.check());', // the owner's way: let through
      'const hidden = pageHidden();',
    ].join('\n');
    expect(scanFile('apps/app/src/state/loading.ts', text, sig).hits.map((h) => h.line)).toEqual([1, 2, 3, 4, 5, 6]);
    expect(signaturesFor('apps/app/src/page-life.ts', sig)).toEqual([]); // the owner's own file
  });

  it('a list of command ids in the app or ui is flagged; one id, or an id map for key hints, is not (ADR 064)', () => {
    const sig = SIGNATURES.filter((s) => s.id === 'command-id-list');
    const text = [
      "const STAYS = new Set(['palette.open', 'edit.undo']);",
      "if (['task.new', 'task.delete'].includes(id)) return;",
      "run('task.rename', edit);",
      "const FIELD_COMMAND = { do_date: 'task.setDoDate', due_date: 'task.setDueDate' };",
      "return [item('task.moveTo'), item('task.delete')];",
      "if (id === 'task.delete') return;", // caught (ADR 134): one id compared
      'const stays = cmd.id !== "palette.open";', // caught
      "if ('edit.undo' == id) undo();", // caught: the id on the left
      "if (kind === 'task' || mode === 'view') return;", // an area alone, no command id: let through
      "if (key === 'tasks.x') return;", // no command area: let through
    ].join('\n');
    expect(scanFile('apps/app/src/store.ts', text, sig).hits.map((h) => h.line)).toEqual([1, 2, 6, 7, 8]);
    expect(scanFile('packages/core/src/view-chips.ts', "if (id === 'view.edit') return;", sig).hits).toHaveLength(1); // core outside the registry too
    // B-36: a surface's commands to show, filtered by the registry's availability through `offeredOf`, pass; another list on the line, or another call, doesn't.
    const offered = [
      "return offeredOf(d.commandsOn(d.now()), ['task.indent', 'task.outdent']).map((id) => menuItem(id));",
      "const ids = offeredOf(available, b.state === 'gone' ? ['view.delete'] : ['view.restoreTask', 'view.unpin']);",
      "const head = offeredOf(ids, ['view.quickFilter' as const, 'selection.start']);",
      "if (['task.new', 'task.delete'].includes(id)) return offeredOf(ids, ['view.edit']);",
      "return offered(ids, ['view.edit', 'view.reset']);",
      "const x = ['view.edit', 'view.reset'].filter((id) => ids.includes(id));",
      // review F1 of af9a08f: only the order is let through, and only after the registry's answer; the rest of the line is checked
      "if (offeredOf([id], ['task.delete', 'trash.purge']).length > 0) return;",
      "return offeredOf(ids, ['view.edit']).filter((x) => x === 'view.reset');",
      "const a = offeredOf(ids, ['view.edit']); if (id === 'task.delete') return;",
      "return offeredOf(ids, ['view.edit']).concat(['task.indent', 'task.outdent']);",
      "return [...offeredOf(d.commandsOn(target), ['view.edit']), ...offeredOf(ids, ['edit.undo', 'edit.redo'])];",
      "const ids = offeredOf(ids, id === 'task.delete' ? ['view.edit'] : ['view.reset']);", // review N2 of bda4805: an id compared inside the order
      // ADR 218: `shownOf`, a surface's commands always shown (disabled where not offered), is read as `offeredOf` is
      "return shownOf(ids, ['view.moveUp', 'view.moveDown']).map(item);",
      "if (shownOf([id], ['group.moveUp', 'group.moveDown']).length) return;",
    ].join('\n');
    expect(scanFile('apps/app/src/state/menus.ts', offered, sig).hits.map((h) => h.line)).toEqual([
      4, 5, 6, 7, 8, 9, 10, 12, 14,
    ]);
    // ADR 215: the same call broken over lines by the formatter is read as one; another list inside it is still caught.
    const broken = [
      '    const ids = offeredOf(',
      '      d.viewCommands(),',
      "      b.state === 'gone' ? ['view.delete'] : ['view.restoreTask', 'view.unpin', 'view.delete'],",
      '    );',
      '    const more = offeredOf(',
      "      ['task.delete', 'trash.purge'],",
      "      ['view.edit'],",
      '    );',
      "    if (id === 'task.delete') return offeredOf(",
      '      ids,',
      "      ['view.edit', 'view.reset'],",
      '    );',
      '    const shown = shownOf(', // ADR 218: shownOf's, broken over lines, read as offeredOf's
      '      d.commandsOn(target),',
      "      ['group.moveUp', 'group.moveDown'],",
      '    );',
    ].join('\n');
    expect(scanFile('apps/app/src/state/menus.ts', broken, sig).hits.map((h) => h.line)).toEqual([6, 7, 9]);
    expect(signaturesFor('packages/core/src/commands/registry.ts', sig)).toEqual([]);
  });

  it('a literal list, union or label map of built-in fields is flagged; one field, a command map or the catalogue’s helpers are not (R-01, ADR 068)', () => {
    const sig = SIGNATURES.filter((s) => s.id === 'builtin-field-list');
    const text = [
      "for (const f of ['do_date', 'due_date', 'deadline'] as const) {",
      "kind: 'inbox' | 'someday';",
      "if (field.name === 'inbox' || field.name === 'someday') return;",
      "const labels = { do_date: 'Do date', due_date: 'Due' };",
      "if (f === 'do_date') return;",
      "const FIELD_COMMAND = { do_date: 'task.setDoDate', due_date: 'task.setDueDate' };",
      'for (const f of DATE_FIELDS) out.push(builtinName(f));',
      '// a do_date, due_date or deadline in prose',
      "  ['do_date', ['do'], 'date'], ['due_date', ['due'], 'date'],", // R-119: quick entry's old tuples
      "BUILTIN_FIELDS.filter((f) => f.settable && f.name !== 'parent_id' && f.name !== 'do_time')", // R-119: ruleFields' old exclusions
      "const NOT_FILTERED = ['do_time', 'parent_id', 'depth'];", // R-119: the editor's old list
      "first && ['created_at', 'updated_at'].includes(first.field)", // R-119: placement's old list
      "if (f.name === 'parent_id') return; const SECTIONS = [['tags', 'Tags'], ['views', 'Views']];",
      "const LABELS = [['do_date', 'Do date']];", // ADR 134: a labelled tuple
      "const ALIASES = [['inbox', 'in'], ['someday', 'later']];", // ADR 134: a list of tuples
      "const pair = ['parent_id', id];", // one field and a value: let through
    ].join('\n');
    expect(scanFile('packages/core/src/x.ts', text, sig).hits.map((h) => h.line)).toEqual([
      1, 2, 3, 4, 9, 10, 11, 12, 14, 15,
    ]);
    expect(scanFile('packages/filter/src/fields.ts', text, sig).hits).toEqual([]); // the owner
  });

  it('builtin-field-list knows every built-in field the catalogue has, but the ones that are ordinary words (ADR 134)', async () => {
    const { BUILTIN_FIELDS } = await import('../../packages/filter/src/fields');
    const sig = SIGNATURES.filter((s) => s.id === 'builtin-field-list');
    const commonWords = ['title', 'notes', 'status', 'tags', 'depth']; // a DOM title, a tree's depth…: no list of fields
    const names = BUILTIN_FIELDS.map((f) => f.name);
    const caught = names.filter(
      (n) => scanFile('packages/core/src/x.ts', `const xs = ['${n}', '${n}'];`, sig).hits.length > 0,
    );
    expect(caught).toEqual(names.filter((n) => !commonWords.includes(n)));
  });

  it('a key glyph written by hand in a story is flagged, as in a component (R-159)', () => {
    const sig = SIGNATURES.filter((s) => s.id === 'literal-key-glyph');
    expect(
      scanFile(
        'packages/ui/src/stories/ContextMenu.story.vue',
        "{ id: 'task.delete', label: 'Delete task', keys: '⌫' },",
        sig,
      ).hits,
    ).toHaveLength(1);
    expect(scanFile('packages/ui/src/stories/menu-items.ts', "where: '⌘1' }", sig).hits).toHaveLength(1);
    expect(
      scanFile('packages/ui/src/stories/ContextMenu.story.vue', "storyItem('task.delete', { separator: true })", sig)
        .hits,
    ).toEqual([]);
  });

  it('the common words count as a list of fields in a run of three, or beside a catalogue list; two alone don’t (R-159)', () => {
    const sig = SIGNATURES.filter((s) => s.id === 'builtin-field-list');
    const text = [
      "const LISTED = ['title', 'notes', 'status', ...DATE_FIELDS];", // R-159: Settings' old list
      "const SHOWN = ['tags', ...FLAG_FIELDS];",
      "const AFTER = [...DATE_FIELDS, 'tags'];", // review F4 of 8e1de32: the mirror form
      "const attrs = ['title', 'status'];", // a DOM title and a state: let through
      "for (const c of ['title', 'id']) out[c] = x;", // one word: let through
    ].join('\n');
    expect(scanFile('packages/ui/src/logic/x.ts', text, sig).hits.map((h) => h.line)).toEqual([1, 2, 3]);
  });

  it('a .catch handler that drops its error is flagged; one that reads it is not (ADR 052, ADR 134)', () => {
    const sig = SIGNATURES.filter((s) => s.id === 'catch-to-fallback');
    const text = [
      'load().catch(() => null);', // caught: no parameter
      'load().catch((e) => fallback);', // caught (ADR 134): a parameter never read
      'load().catch(e => []);', // caught
      'load().catch(async (_e: unknown) => {',
      '  state.x = null;',
      '});', // caught (line 4): unread over lines
      'load().catch((e: unknown) => Promise.reject(problem(e)));', // the error passed on: let through
      'load().catch((e: unknown) => {',
      '  if (alive) show(e);',
      '});', // read in a body over lines: let through
      'load().catch(report);', // a named handler: let through
      'load().catch((err) => log(errors));', // caught: `errors` isn't `err`
    ].join('\n');
    expect(scanFile('apps/app/src/store.ts', text, sig).hits.map((h) => h.line)).toEqual([1, 2, 3, 4, 12]);
    expect(scanFile('scripts/verify-fast.ts', 'run().catch(() => null);', sig).hits).toHaveLength(1); // scripts too (R-169)
  });

  it('instants are read and zones asked only in the Clock and the date formatters (R-04, ADR 134)', () => {
    const sig = SIGNATURES.filter((s) => s.id === 'clock-zone');
    const text = [
      'const ms = Date.parse(task.completed_at);',
      'const f = new Intl.DateTimeFormat(undefined, { weekday: "short" });',
      'const off = d.getTimezoneOffset();', // caught
      'const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;', // caught
      'const day = localIsoDate(now, ctx.clock.timeZone);',
      'const n = Intl.NumberFormat();', // let through
      "const zones = Intl.supportedValuesOf('timeZone');", // caught: the zones a device knows are clock.ts's
      'const zones = deviceZones();', // let through
    ].join('\n');
    expect(scanFile('packages/core/src/tasks.ts', text, sig).hits.map((h) => h.line)).toEqual([1, 2, 3, 4, 7]);
    expect(signaturesFor('packages/core/src/clock.ts', sig)).toEqual([]);
    expect(signaturesFor('packages/ui/src/logic/format.ts', sig)).toEqual([]);
  });

  it('text never compares by locale in product code (§3, ADR 134)', () => {
    const sig = SIGNATURES.filter((s) => s.id === 'locale-compare');
    const text = 'names.sort((a, b) => a.localeCompare(b));\nnames.sort(ordinal);';
    expect(scanFile('packages/core/src/tags.ts', text, sig).hits.map((h) => h.line)).toEqual([1]);
    expect(scanFile('packages/filter/src/text-order.ts', text, sig).hits.map((h) => h.line)).toEqual([1]); // allowed nowhere
    expect(signaturesFor('packages/core/src/tags.test.ts', sig)).toEqual([]); // tests may
  });

  it('a hand-written SQL quote scanner is flagged outside the scanner and storage’s splitter (R-08)', () => {
    const sig = SIGNATURES.filter((s) => s.id === 'sql-tokeniser');
    const text = [
      'if (ch === "\'" || ch === \'"\') {',
      "} else if (c !== '\"') {",
      '  case "\'":',
      "if (s[i] === '\\'') i++;", // caught: any comparison with a quote
      'const quote = "\'";',
      "if (ch === '?') out += v;",
      "x === 'a' || y === 'b'", // let through: a quote as a value, other characters
    ].join('\n');
    expect(scanFile('packages/ui/src/logic/editor.ts', text, sig).hits.map((h) => h.line)).toEqual([1, 2, 3, 4]);
    expect(scanFile('packages/filter/src/sql.ts', text, sig).hits).toEqual([]);
  });

  it('a row’s lifecycle columns are written and read only in lifecycle.ts, isDeleted on every table since R-84; their types and the storage schema are not flagged (ADR 082)', () => {
    const sig = SIGNATURES.filter((s) => s.id === 'lifecycle-write' || s.id === 'lifecycle-read');
    const text = [
      "await tx.update('task', t, { purged_at: at });",
      'const back = { isDeleted: 0, deleted_at: null };', // caught: a partial write
      "sql: 'SELECT id FROM task WHERE purged_at IS NULL'",
      "state: t.purged_at ? 'gone' : 'live',", // caught: a hand-made read
      "sql: 'SELECT id FROM task t WHERE t.isDeleted IS NOT 1'",
      'rows.filter((r) => r.isDeleted !== 1)',
      'WHERE isDeleted = 1', // caught: a hand-made liveness test, on any table (review F2)
      'const rows = query<{ id: string; deleted_at: string | null }>(q);',
      "sql: 'SELECT id, deleted_at FROM task'",
      'x.deleted_at === y.deleted_at', // let through
      "if (c === 'isDeleted') v = 0;",
      'const stored = query<{ id: string; isDeleted: number | null }>(q);', // let through: a column name, its type
      "tx.update('view', id, { isDeleted: 1 });",
      "tx.upsert('task_tag', id, { task_id, tag, isDeleted: 0 });", // caught since R-84: `deleted` and `revived`
    ].join('\n');
    expect(scanFile('packages/core/src/operations/trash.ts', text, sig).hits.map((h) => h.line)).toEqual([
      1, 2, 3, 4, 5, 6, 7, 13, 14,
    ]);
    expect(scanFile('packages/core/src/lifecycle.ts', text, sig).hits).toEqual([]);
    expect(scanFile('packages/storage/src/schema.ts', "    deleted_at: 'text',", sig).hits).toEqual([]);
  });

  it('a task’s status is compared in SQL only in status.ts; code comparing a read Status is not flagged (ADR 113)', () => {
    const sig = SIGNATURES.filter((s) => s.id === 'status-read');
    const text = [
      "sql: `SELECT id FROM task WHERE status = 'open'`",
      "AND c.status = 'open') AS open_child_count",
      "sum(CASE WHEN t.status = 'done' THEN 1 ELSE 0 END)", // caught
      "WHERE t.status IS NOT 'done'",
      "WHERE status <> 'done'",
      "WHERE status IN ('open')",
      "WHERE status NOT IN ('open', 'done')", // caught
      "return task.status === 'open' && x;",
      "if (fields.status !== 'open') a();",
      "const status: Status = 'open';",
      "${statusIs('open', 'c')}", // let through
    ].join('\n');
    expect(scanFile('packages/core/src/query.ts', text, sig).hits.map((h) => h.line)).toEqual([1, 2, 3, 4, 5, 6, 7]);
    expect(scanFile('packages/core/src/status.ts', text, sig).hits).toEqual([]);
  });

  it('a command’s key read by its id is flagged outside CommandButton; a written-out key or a key by variable is not (ADR 101)', () => {
    const sig = SIGNATURES.filter((s) => s.id === 'hint-with-command');
    const text = [
      ':title="`New task (${store.keyOf(\'task.new\')})`"',
      '<span>{{ keyOf("trash.restore") }}</span>',
      "const k = keyOf( 'pane.close');", // caught
      "provide(KEY_OF, (id) => (id.startsWith('keys:') ? formatKeys(id.slice(5), platform) : keyOf(id)));",
      '{{ keyOf(c.command) }}',
      "keyOf('keys:Escape')", // let through
    ].join('\n');
    expect(scanFile('apps/app/src/App.vue', text, sig).hits.map((h) => h.line)).toEqual([1, 2, 3]);
    expect(scanFile('packages/ui/src/components/CommandButton.vue', text, sig).hits).toEqual([]);
  });

  it('a key handled outside the scope stack is flagged; App.vue’s one listener, keyup and a scope are not (ADR 102)', () => {
    const sig = SIGNATURES.filter((s) => s.id === 'key-handler');
    const text = [
      '<input @keydown="onKey" />',
      '<input @keydown.enter.prevent="save()" />',
      '<div v-on:keydown="onKey">',
      "window.addEventListener('keydown', onKey, { capture: true });", // caught
      "onKeyStroke('Escape', close);",
      "useEventListener(window, 'keydown', onKey);",
      '<input @keypress="onKey" />',
      'el.onkeydown = onKey;', // caught
      "useEventListener(target(), 'keydown', onKey);",
      "h('input', { onKeydown: onKey })", // caught
      '<input @keyup="syncCaret" />',
      "useFieldKeys('field', () => box.value, run);",
      "useKeymap(keepsKeys('dialog'));",
      "window.addEventListener('pointerdown', onPointer);", // let through
    ].join('\n');
    expect(scanFile('packages/ui/src/components/X.vue', text, sig).hits.map((h) => h.line)).toEqual([
      1, 2, 3, 4, 5, 6, 7, 8, 9, 10,
    ]);
    expect(scanFile('apps/app/src/App.vue', text, sig).hits).toEqual([]);
  });

  it('a menu of the library’s parts outside ContextMenu.vue is flagged; using ContextMenu is not (R-26)', () => {
    const sig = SIGNATURES.filter((s) => s.id === 'menu-parts');
    const text = [
      "import { ContextMenuContent, ContextMenuItem } from 'reka-ui';",
      '<ContextMenuRoot @update:open="open">',
      '<DropdownMenuContent class="m">', // caught
      "import ContextMenu from './ContextMenu.vue';",
      '<ContextMenu label="Task actions" :items="menu">',
      '</ContextMenu>',
      'function onTreeContextMenu(e: MouseEvent) {',
      '@contextmenu.capture="onContextMenu"', // let through
    ].join('\n');
    expect(scanFile('packages/ui/src/components/X.vue', text, sig).hits.map((h) => h.line)).toEqual([1, 2, 3]);
    expect(scanFile('packages/ui/src/components/ContextMenu.vue', text, sig).hits).toEqual([]);
  });

  it('timer-literal: a timer’s delay is a named constant, on one line or closing a callback (R-14)', () => {
    const sig = SIGNATURES.filter((s) => s.id === 'timer-literal');
    const text = [
      'setTimeout(() => URL.revokeObjectURL(url), 1000);',
      'previewTimer = setTimeout(() => {',
      '  run();',
      '}, 120);',
      'setInterval(tick, 60_000);',
      'setTimeout(() => {',
      '}), 5);', // caught: 1, 4, 5, 7
      'setTimeout(fn, DOUBLE_CLICK_MS);',
      'setTimeout(() => {',
      '}, PREVIEW_DEBOUNCE_MS);',
      'setTimeout(fn, 0);',
      'setTimeout(() => store.focusMoved());',
      'clearTimeout(previewTimer);', // let through
    ].join('\n');
    expect(scanFile('apps/app/src/x.ts', text, sig).hits.map((h) => h.line)).toEqual([1, 4, 5, 7]);
    expect(scanFile('apps/app/src/y.ts', ['f({', '  x: 1,', '}, 2);'].join('\n'), sig).hits).toEqual([]); // a callback closing with a number, no timer
    expect(scanFile('packages/ui/src/logic/timing.ts', text, sig).hits).toEqual([]);
  });

  it('[SYNC-18] [SYNC-22] reka-style-element: no reka part that adds a style element the policy refuses (review F3 of f309408)', () => {
    const sig = SIGNATURES.filter((s) => s.id === 'reka-style-element');
    const text = [
      "import { ComboboxContent, ComboboxViewport } from 'reka-ui';",
      '  CalendarRoot, SelectViewport,',
      '      <ComboboxViewport class="pk-viewport">',
      '<scroll-area-viewport>',
      "import { Viewport, DialogRoot } from 'reka-ui';",
      '<SplitterGroup direction="x">',
      '  Viewport,',
      '<viewport>',
      '  ScrollAreaViewport', // caught
      "<!-- Not reka's own viewport part: it adds a style element -->",
      '<div class="pk-viewport" role="presentation">',
      "import { ComboboxContent, ComboboxItem } from 'reka-ui';",
      '// the ComboboxViewport scrolls',
      'const viewport = ref(null);',
      " * reka's SelectViewport adds a style element, so it is refused", // let through
    ].join('\n');
    expect(scanFile('packages/ui/src/components/X.vue', text, sig).hits.map((h) => h.line)).toEqual([
      1, 2, 3, 4, 5, 6, 7, 8, 9,
    ]);
  });

  it('[SYNC-22] reka-style-element knows every reka part that adds a style element, read from reka itself (rule 4)', () => {
    const dist = 'node_modules/reka-ui/dist';
    const parts = readdirSync(dist, { recursive: true, encoding: 'utf8' })
      .filter((f) => f.endsWith('.js') && !f.endsWith('index.js') && !f.includes('/utils/'))
      .filter((f) => /as: "style"|utils\/style\.js/.test(readFileSync(join(dist, f), 'utf8')))
      .map((f) => basename(f, '.js'));
    expect(parts.length).toBeGreaterThan(0);
    expect([...new Set(parts)].sort()).toEqual([...REKA_STYLE_PARTS].sort());
  });

  it('switch-by-hand: an on/off switch is Switch.vue (R-26, review F1 of b0da65a)', () => {
    const sig = SIGNATURES.filter((s) => s.id === 'switch-by-hand');
    const text = [
      '<input type="checkbox" role="switch" class="switch" />',
      '.switch:checked::after {',
      "import { SwitchRoot, SwitchThumb } from 'reka-ui';", // caught
      "import Switch from './Switch.vue';",
      '<Switch :checked="on" label="Pin to sidebar" @change="pin" />',
      'switch (kind) {',
      '<label class="pin">', // let through
    ].join('\n');
    expect(scanFile('packages/ui/src/components/X.vue', text, sig).hits.map((h) => h.line)).toEqual([1, 2, 3]);
    expect(scanFile('packages/ui/src/components/Switch.vue', text, sig).hits).toEqual([]);
  });

  it('danger-by-hand: a control’s destructive look comes from its command (ADR 104)', () => {
    const sig = SIGNATURES.filter((s) => s.id === 'danger-by-hand');
    const text = [
      `<CommandButton command="task.delete" label="Delete tasks" class="action danger">`,
      `:class="{ danger: c.id === 'trash.purge' }"`,
      `<ConfirmButton class="danger" command="x" />`, // caught
      `<button type="button" class="button danger" @click="emit('discard')">Discard</button>`,
      '<div class="danger">',
      '.act.danger {',
      `:class="{ danger: dangerOf(command) }"`,
      '<CommandButton command="task.delete" label="Delete tasks" class="action">', // let through
    ].join('\n');
    expect(scanFile('packages/ui/src/components/X.vue', text, sig).hits.map((h) => h.line)).toEqual([1, 2, 3]);
    expect(scanFile('packages/ui/src/components/CommandButton.vue', text, sig).hits).toEqual([]);
  });

  it('danger-by-hand sees a tag whose attributes span lines, and only inside a command control (review F1 of 180436a)', () => {
    const sig = SIGNATURES.filter((s) => s.id === 'danger-by-hand');
    const text = [
      '<CommandButton',
      '  command="task.delete"',
      '  class="action danger"',
      '>', // caught (line 3)
      '<button',
      '  type="button"',
      '  class="button danger"',
      '>',
      '<div class="danger">', // let through
    ].join('\n');
    expect(scanFile('packages/ui/src/components/X.vue', text, sig).hits.map((h) => h.line)).toEqual([3]);
  });

  it('command-id-list knows every area of command id the registry has (ADR 064 review F3)', async () => {
    const { createDefaultRegistry } = await import('../../packages/core/src/commands/defaults');
    const areas = new Set(
      createDefaultRegistry()
        .all()
        .map((c) => c.id.split('.')[0]),
    );
    expect([...areas].filter((a) => !COMMAND_AREAS.includes(a as string))).toEqual([]);
  });

  it('a straight apostrophe inside a single-quoted test name is named (ADR 085)', () => {
    const sig = SIGNATURES.filter((s) => s.id === 'test-name-apostrophe');
    const caught = [
      "it('doesn't wait for itself', () => {",
      "  test.only('a task's title', async () => {",
      "describe('the owner's list', () => {",
      "  it.skip('[CMD-01] can't undo', () => {",
      "it('the users' list', () => {", // an apostrophe ending a word (review F1)
    ];
    for (const line of caught) expect(scanFile('packages/core/src/x.test.ts', line, sig).hits, line).toHaveLength(1);
    expect(scanFile('tests/e2e/x.spec.ts', caught[0] as string, sig).hits).toHaveLength(1);
    // What it must let through: the typographic ’, other quotes, an escaped quote, and calls that aren't test names.
    const allowed = [
      "it('doesn’t wait for itself', () => {",
      'it("doesn\'t wait for itself", () => {',
      "it(`doesn't wait for itself`, () => {",
      "it('doesn\\'t wait for itself', () => {",
      "it('[CMD-01] a task', () => {",
      "it('a' + 'b', () => {",
      "expect(submit('a')).toBe('b');",
      "await commit('x'); split('y')",
    ];
    for (const line of allowed) expect(scanFile('packages/core/src/x.test.ts', line, sig).hits, line).toEqual([]);
    // Only test files: product code may call a function named `test`.
    expect(scanFile('packages/core/src/x.ts', caught[0] as string, sig).hits).toEqual([]);
  });

  it('code after a doc comment with only blank lines between is flagged: the comment lost its declaration (four times on 2026-10-17)', () => {
    const sig = SIGNATURES.filter((s) => s.id === 'detached-doc-comment');
    const caught = [
      'const a = 1;',
      '/** [DATA-09] records who changed the task. */',
      '',
      'export async function createTaskTx() {}',
      '',
      '/**',
      ' * Two lines.',
      ' */',
      '',
      '',
      'const b = 2;',
    ].join('\n');
    expect(scanFile('packages/core/src/x.ts', caught, sig).hits.map((h) => h.line)).toEqual([4, 11]);
    const allowed = [
      ['/** A file header: the first thing in the file. */', '', 'import { x } from "y";'], // a file's header, then the code
      ['/** Doc. */', 'const a = 1;'], // right above its declaration
      ['/* A plain block. */', '', 'const a = 1;'], // not a doc comment
      ['/** Doc. */', 'const a = 1;', '', 'const b = 2;'], // the blank line is after the declaration
      ['const a = 1; /** inline */', '', 'const b = 2;'],
    ];
    for (const lines of allowed)
      expect(scanFile('packages/core/src/x.ts', lines.join('\n'), sig).hits, lines.join(' | ')).toEqual([]);
  });

  it('a doc comment right after another is flagged: one has lost its declaration (found three times on 2026-10-02)', () => {
    const sig = SIGNATURES.filter((s) => s.id === 'stacked-doc-comment');
    const text = [
      '/** A. */',
      '/** B. */',
      'const b = 1;',
      '/**',
      ' * C.',
      ' */',
      '/** C2. */',
      'const c = 1;',
      '  /** D. */',
      '  d: 1,',
      '  /** E. */',
      '  e: 2,',
    ].join('\n');
    expect(scanFile('packages/core/src/x.ts', text, sig).hits.map((h) => h.line)).toEqual([2, 7]);
    // What it must let through (review F8): other block comments before a doc comment.
    const allowed = [
      ['/* License: MIT */', '/** Doc. */', 'export const a = 1;'],
      ['/*', ' * License header', ' */', '/** Doc. */', 'export const a = 1;'],
      ['<script setup lang="ts">', '/* eslint-disable no-console -- a demo */', '/** Doc. */', 'const a = 1;'],
      ['const a = 1; /* x */', '/** Doc. */', 'const b = 2;'],
      ['/** One-liner. */', 'const a = 1;', '/** Next. */', 'const b = 2;'],
      ['/**/', '/** Doc. */', 'const a = 1;'],
      ['/************', ' * Banner', ' ************/', '/** Doc. */', 'const a = 1;'],
      ["const s = '*/';", '/** Doc. */', 'const a = 1;'],
      ['// see /** this */', '/** Doc. */', 'const a = 1;'],
    ];
    // A doc comment that mentions a glob (generated/*) is still a doc comment (review F10).
    const glob = ['/**', ' * Reads generated/* and docs/spec/*.md.', ' */', '/** Next. */', 'const a = 1;'].join('\n');
    expect(scanFile('packages/core/src/x.ts', glob, sig).hits.map((h) => h.line)).toEqual([4]);
    for (const lines of allowed)
      expect(scanFile('packages/ui/src/x.vue', lines.join('\n'), sig).hits, lines.join(' | ')).toEqual([]);
    // An orphan with a blank line before the next doc comment is caught too (found 2026-10-11: a deleted function's comment left behind) …
    expect(
      scanFile(
        'packages/ui/src/x.ts',
        ['const a = 1;', '/** Orphan. */', '', '/** Next. */', 'const b = 2;'].join('\n'),
        sig,
      ).hits.map((h) => h.line),
    ).toEqual([4]);
    // … but a file's header, then a blank line, then the first declaration's doc comment is fine.
    for (const header of [
      ['/** The module. */', '', '/** First. */', 'const a = 1;'],
      ['', '/**', ' * The module.', ' */', '', '/** First. */', 'const a = 1;'],
    ]) {
      expect(scanFile('scripts/lib/x.ts', header.join('\n'), sig).hits, header.join(' | ')).toEqual([]);
    }
  });

  it('tests read through core and write through writtenElsewhere, never storage.query or storage.mutate (ADR 049, ADR 120)', () => {
    const sig = SIGNATURES.filter((s) => s.id === 'test-storage');
    const text = [
      "const rows = await t.storage.query({ sql: 'SELECT 1', params: [] });", // caught
      "await t.storage.mutate([{ type: 'update', table: 'task', id, values: { parent_id } }]);", // caught
      'await mac.storage?.mutate(ops);', // caught
      'const row = await readTask(t, id);', // let through
      "await writtenElsewhere(t, 'task', id, { parent_id });", // let through
      'await a.mutate([insert(id)]);', // an adapter under another name: not seen (the named blind spot)
      "await inTx(t.ctx, (tx) => tx.update('task', id, { order_key: 'a5' }));", // caught (R-195): signed by this device
      "tx.insert('task', { title }, id);", // caught
      "await tx.upsert('task_tag', id, values); await tx.upsertKnown('task', id, values, row);", // caught
      'await inTx(t.ctx, (tx) => updateTaskTx(tx, t.ctx, id, { title }));', // let through: an operation
      'const updated = ctx.update(x);', // let through
      "tx.touch('task', id);", // caught: it signs the row by this device too
    ].join('\n');
    for (const file of [
      'packages/core/src/x.test.ts',
      'apps/app/src/state/x.test.ts',
      'tests/sync/x.test.ts',
      'tests/sync/harness.ts',
    ]) {
      expect(
        scanFile(file, text, sig).hits.map((h) => h.line),
        file,
      ).toEqual([1, 2, 3, 7, 8, 9, 12]);
    }
    for (const file of [
      'packages/core/src/testing.ts',
      'packages/core/src/tx.test.ts',
      'packages/core/src/undo-rows.test.ts',
      'tests/integration/x.test.ts',
      'tests/e2e/x.spec.ts',
    ])
      expect(scanFile(file, text, sig).hits, file).toEqual([]);
  });

  it('tests and stories take the fixture’s day from FIXTURE_TODAY, not a copy of it (R-103)', () => {
    const sig = SIGNATURES.filter((s) => s.id === 'fixture-date-literal');
    const text = [
      "const today = '2026-09-27';", // caught
      'expect(name).toBe(`x-export-2026-09-27.json`);', // caught: the day inside a longer text
      'const clock = testClock(Date.UTC(2026, 8, 27, 12, 0, 0));', // caught
      "await storedAs(t, { completed_at: '2026-09-27T08:00:00.000Z' });", // an instant on that day: let through
      'const today = FIXTURE_TODAY;', // let through
    ].join('\n');
    for (const file of [
      'packages/core/src/x.test.ts',
      'tests/e2e/x.spec.ts',
      'tests/sync/harness.ts',
      'apps/app/src/state/testing.ts',
      'packages/ui/src/stories/X.story.vue',
    ]) {
      expect(
        scanFile(file, text, sig).hits.map((h) => h.line),
        file,
      ).toEqual([1, 2, 3]);
    }
    for (const file of [
      'packages/filter/src/testing.ts',
      'packages/core/src/clock.test.ts',
      'packages/core/src/seed/fixture.ts',
    ])
      expect(signaturesFor(file, sig), file).toEqual([]);
  });

  it('every repair its modules export is guarded, from its first line, however its context is named (R-124)', () => {
    const sig = SIGNATURES.filter((x) => x.id === 'repair-outside-maintenance');
    const text = [
      'await repairInstants(d.core);', // caught: the repair the hand-written list missed, given the app's context
      'const fixed = await repairOrphans(t.ctx);', // caught
      'repairNote: repairNote(v),', // let through: a sidebar label, no repair module exports it
      'toast(repairToast(result));', // let through
    ].join('\n');
    expect(scanFile('apps/app/src/state/loading.ts', text, sig).hits.map((h) => h.line)).toEqual([1, 2]);
    expect(String(sig[0]?.pattern)).toContain('repairInstants');
  });

  it('a property is looked up through core’s owner (R-136)', () => {
    const sig = SIGNATURES.filter((x) => x.id === 'property-lookup');
    const text = [
      'const prop = s.properties.find((x) => x.id === p.property);',
      'labelOf: (field) => schema?.properties.find((p) => p.key === field)?.label,',
      'const p = schema && allProperties(schema).find((x) => x.id === id);',
      'if (pBinding === undefined) return properties.find((p) => p.key === DEFAULT_P_KEY);',
      'if (allProperties(schema).some((x) => x.key === key)) throw new CoreError(taken);', // `.some` alike (review F1 of e055534)
      'return view.chip_props.flatMap((k) => properties.filter((p) => p.key === k));', // R-236: `.filter`
      "if (!builtinField(f) && schema.flagged.some((p) => p.key === f)) problems.push('');", // R-236: the flagged list
      'const at = s.hidden.findIndex((p) => p.id === id);', // R-236: `.findIndex`, the hidden list
      'const p = ctx.properties.find((q) => groupsByProperty(q) && q.key === key);', // R-509: a condition before the test
      'if (schema.hidden.includes(p)) return;', // let through: a property in hand, not a lookup by id or key
      'const option = p.options.find((o) => o.id === value);', // let through: an option, not a property
      'const view = views.find((v) => v.id === id);', // let through
    ].join('\n');
    expect(scanFile('apps/app/src/state/pickers.ts', text, sig).hits.map((h) => h.line)).toEqual([
      1, 2, 3, 4, 5, 6, 7, 8, 9,
    ]);
    expect(signaturesFor('packages/core/src/query.ts', sig)).toEqual([]);
    // ui too (R-215); PropertySettings' display rows carry reasoned exceptions
    expect(
      scanFile(
        'packages/ui/src/components/ConditionRow.vue',
        'const isProperty = (field: string) => props.ctx.properties.some((p) => p.key === field);',
        sig,
      ).hits,
    ).toHaveLength(1);
  });

  it('whether an id names an option the property still has is values.ts’s (R-502, [DATA-12])', () => {
    const sig = SIGNATURES.filter((x) => x.id === 'option-known-by-hand');
    const text = [
      'return property.options.some((o) => o.id === group) ? { schema, property, value: group } : undefined;', // group-drop.ts's
      "return { parent, group: typeof set === 'string' && (property.options ?? []).some((o) => o.id === set) ? set : '' };", // into-view.ts's
      ": entryGroup !== undefined && (!options || entryGroup === '' || options.some((o) => o.id === entryGroup)) ? [entryGroup] : [];", // the app's
      'const known = p.options?.some((x) => x.id === id) ?? false;', // optional chaining
      'const label = p.options.find((o) => o.id === value)?.label;', // let through: a label for display
      'if (isKnownOption(property, set)) return set;', // let through: the owner
      'const view = views.some((v) => v.id === id);', // let through: not options
    ].join('\n');
    expect(scanFile('apps/app/src/state/loading.ts', text, sig).hits.map((h) => h.line)).toEqual([1, 2, 3, 4]);
    expect(signaturesFor('packages/core/src/values.ts', sig)).toEqual([]);
    expect(signaturesFor('packages/filter/src/literals.ts', sig)).toEqual([]); // filter's literal check, its own layer's
  });

  it('two values are compared by value, never by their JSON text (R-128, ADR 126 decision 4)', () => {
    const sig = SIGNATURES.filter((x) => x.id === 'json-equality');
    const text = [
      'const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);', // both sides
      'const changed = JSON.stringify(applied) !== JSON.stringify(q.applied);',
      'const nothing = parsed.ok && JSON.stringify(parsed.filter) === \'{"all":[]}\';', // a literal text
      'hasChanges: computed(() => openedJson !== JSON.stringify(current.value)),', // one side, on the right
      'filter: JSON.stringify(mapFilterFields(v.filter, rename)),', // let through: writing JSON
      'if (!sameJson(applied, q.applied)) reload();', // let through: the owner
    ].join('\n');
    expect(scanFile('apps/app/src/state/quick-filter.ts', text, sig).hits.map((h) => h.line)).toEqual([1, 2, 3, 4]);
    expect(signaturesFor('packages/core/src/json.ts', sig)).toEqual([]);
  });

  it('a property command takes an id, never a key (ADR 125, R-113)', () => {
    const sig = SIGNATURES.filter((x) => x.id === 'property-command-by-key');
    const text = [
      'add<{ key: string; edit: PropertyEdit }>({',
      'add<{ key?: string; on: boolean }>({',
      'add<{ id: string; newKey: string; confirmed?: boolean }>({',
    ].join('\n');
    expect(scanFile('packages/core/src/commands/properties.ts', text, sig).hits.map((h) => h.line)).toEqual([1, 2]);
    // R-127: every command file, the arguments' types too: a value is set on a picked property by its id (ADR 125 decision 5).
    const args = [
      'type PropertyArgs = { key: string; value: unknown } | { key: string; toggle: string };',
      'type PropertyArgs = { id: PropId; value: unknown };',
    ].join('\n');
    expect(scanFile('packages/core/src/commands/args.ts', args, sig).hits.map((h) => h.line)).toEqual([1]);
    expect(signaturesFor('packages/core/src/commands/defaults.ts', sig)).toEqual(sig);
  });

  it('only screens.ts switches the screen (ADR 127, R-77)', () => {
    const sig = SIGNATURES.filter((x) => x.id === 'screen-assignment');
    const text = ["state.screen = 'settings';", "if (state.screen === 'list') go();", "d.showScreen('settings');"].join(
      '\n',
    );
    expect(scanFile('apps/app/src/state/settings.ts', text, sig).hits.map((h) => h.line)).toEqual([1]);
    expect(signaturesFor('apps/app/src/state/screens.ts', sig)).toEqual([]);
  });

  it('git runs only through scripts/lib/git.ts, in scripts and their tests too (found 2026-10-02: four private copies left)', () => {
    const gitSig = SIGNATURES.filter((s) => s.id === 'git-outside-lib');
    const text = "execFileSync('git', ['rev-parse', 'HEAD']);\nspawnSync(\"git\", args);\nexecFileSync('npm', ['ci']);";
    expect(scanFile('scripts/x.test.ts', text, gitSig).hits.map((h) => h.line)).toEqual([1, 2]);
    expect(signaturesFor('scripts/lib/git.ts', gitSig)).toEqual([]);
  });

  it('filter text is edited only by filter (ADR 119): a formatFilter result reshaped on its line is caught', () => {
    const sig = SIGNATURES.filter((s) => s.id === 'filter-text-surgery');
    const text = [
      "if (c.op === 'within') return formatFilter(c, ctx).replace(new RegExp(`^${f.alias} in `), '');", // R-57's own line: caught
      'const m = formatFilter(f, schema, { symbols: true }).match(/x/);', // caught
      "const pretty = formatFilter(filter, schema, { symbols: true }) || 'all tasks';", // used whole: let through
      'const text = formatFilter(f, ctx);', // assigned first: not seen (the named blind spot)
    ].join('\n');
    expect(scanFile('packages/ui/src/logic/builder.ts', text, sig).hits.map((h) => h.line)).toEqual([1, 2]);
    expect(signaturesFor('packages/filter/src/format.ts', sig)).toEqual([]);
  });

  it('the platform is read in the e2e tests only by support/platform.ts: a spec, a helper and the chaos test are caught (R-138)', () => {
    const sig = SIGNATURES.filter((s) => s.id === 'e2e-platform');
    const line = "const mod = process.platform === 'darwin' ? 'Meta' : 'Control';";
    for (const f of ['tests/e2e/keys.spec.ts', 'tests/e2e/support/keys.ts', 'tests/chaos/browsers.spec.ts'])
      expect(scanFile(f, line, sig).hits, f).toHaveLength(1);
    expect(signaturesFor('tests/e2e/support/platform.ts', sig)).toEqual([]);
  });

  it('a yes/no git question and a test key have one owner each (R-166)', () => {
    const asks = SIGNATURES.filter((s) => s.id === 'git-question-outside-lib');
    const text =
      "git(['merge-base', '--is-ancestor', a, b], { allowFail: true });\ngit(['cat-file', '-e', tree], { allowFail: true });\ngit(['rev-parse', '--verify', `${base}^{commit}`], { allowFail: true });\ngit(['rev-parse', '-q', '--verify', sha]);\ngit(['merge-base', a, b]);\nisAncestor(a, b);\ngit(['rev-parse', 'HEAD']);";
    expect(scanFile('scripts/verify-commit.ts', text, asks).hits.map((h) => h.line)).toEqual([1, 2, 3, 4]);
    expect(signaturesFor('scripts/lib/git.ts', asks)).toEqual([]);
    expect(signaturesFor('scripts/review/store.ts', asks)).toEqual([]); // reads the remote's sha
    const keys = SIGNATURES.filter((s) => s.id === 'test-key-by-hand');
    const keyText =
      'const k = `${r.project}|${r.id}`;\nconst k = `${t.projectName}|${id}`;\nconst k = `${project}|${id}`;\nconst k = testKey(r);\nconst t = `${run.tree}|${testKey(r)}`;';
    expect(scanFile('scripts/test-impact/analysis.ts', keyText, keys).hits.map((h) => h.line)).toEqual([1, 2, 3]);
    expect(signaturesFor('scripts/test-impact/runlog.ts', keys)).toEqual([]);
  });

  it('changed paths are read only through scripts/lib/git.ts, which names a rename’s old path (R-98)', () => {
    const sig = SIGNATURES.filter((s) => s.id === 'name-only-outside-lib');
    const text =
      "git(['diff', '--name-only', a, b]);\ngit([\"diff-tree\", \"--name-only\", sha]);\ngit(['diff', '--name-status', a]);\n// --name-only, in a comment";
    expect(scanFile('scripts/review/store.ts', text, sig).hits.map((h) => h.line)).toEqual([1, 2]);
    expect(signaturesFor('scripts/lib/git.ts', sig)).toEqual([]);
  });

  it('work is queued only through core’s serial queue (ADR 053): a chain reassigned to itself is caught, other .then calls are not', () => {
    const sig = SIGNATURES.filter((s) => s.id === 'hand-made-queue');
    const text = [
      'queue = queue.then(() => runNow(id));', // caught
      '  tail = tail.then(run);', // caught
      'const next = queue.then(() => x);', // a new name: let through
      'queue = other.then(() => x);', // a different chain: let through
      'p.then((v) => (state.tags = v));', // an ordinary .then
      'requeue = queue.then(f);', // a longer name that only ends the same: let through
      'this.q = this.q.then(() => step());', // caught (ADR 134): a member's chain
      'state.io.tail = state.io.tail.then(run);', // caught
      'this.q = other.q.then(f);', // a different chain: let through
      'x.queue = queue.then(f);', // a different chain: let through
    ].join('\n');
    expect(scanFile('apps/app/src/store.ts', text, sig).hits.map((h) => h.line)).toEqual([1, 2, 7, 8]);
    expect(signaturesFor('packages/core/src/serial-queue.ts', sig)).toEqual([]);
    expect(signaturesFor('apps/app/src/runner.ts', sig)).toEqual(sig);
  });

  it('core, filter, ui and the app never name the storage’s own columns (ADR 057); the domain’s created_at is fine', () => {
    const sig = SIGNATURES.filter((s) => s.id === 'evolu-system-column');
    const text = [
      'const stamp = (r: Row) => String(r.updatedAt ?? r.createdAt);', // caught
      "const LOCAL = new Set(['ownerId']);", // caught
      'values.created_at = r[created];', // the domain column and the declared name: let through
      'const when = ctx.storage.columns.changed;', // let through
    ].join('\n');
    expect(scanFile('packages/core/src/export.ts', text, sig).hits.map((h) => h.line)).toEqual([1, 2]);
    expect(signaturesFor('packages/storage/src/schema.ts', sig)).toEqual([]);
    expect(signaturesFor('packages/core/src/export.test.ts', sig)).toEqual([]);
  });

  it('repairs run only through maintenance() (ADR 057); their own modules define them', () => {
    const sig = SIGNATURES.filter((s) => s.id === 'repair-outside-maintenance');
    const text = [
      'await repairCycles(core);',
      'await repairDuplicateKeys(core);',
      'await repairOrphans(core);',
      'await repairLifecycleMixes(core);',
      'await repairOldTypeValues(core);',
      'await maintenance(core); repairToast(r); repairNote(v);',
      'const repairs = cycles;',
    ].join('\n');
    expect(scanFile('apps/app/src/store.ts', text, sig).hits.map((h) => h.line)).toEqual([1, 2, 3, 4, 5]);
    for (const owner of [
      'packages/core/src/maintenance.ts',
      'packages/core/src/cycles.ts',
      'packages/core/src/repairs/keys.ts',
      'packages/core/src/repairs/orphans.ts',
      'packages/core/src/repairs/lifecycle-mixes.ts',
      'packages/core/src/repairs/old-type-values.ts',
    ])
      expect(signaturesFor(owner, sig)).toEqual([]);
  });

  it('a task write is signed by `Tx`, never by its call site (R-85)', () => {
    const sig = SIGNATURES.filter((s) => s.id === 'hand-signed-write');
    const text = [
      "await tx.update('task', id, { title, updated_by: ctx.device });",
      "const back = { ...revived('task'), updated_by: ctx.device };",
      "{ updated_by : 'repair' }", // caught
      "await tx.touch('task', id);",
      't.updated_by AS updated_by',
      'values[BOOKKEEPING] = ctx.device;', // let through
    ].join('\n');
    expect(scanFile('packages/core/src/tasks.ts', text, sig).hits.map((h) => h.line)).toEqual([1, 2, 3]);
    expect(signaturesFor('packages/core/src/tx.ts', sig)).toEqual([]);
  });

  it('a multi-select’s rows are read and written only by their owner and the projection ([DATA-40]); the table catalogue names the table unquoted (R-58)', () => {
    const sig = SIGNATURES.filter((s) => s.id === 'task-option-table');
    const text = [
      "await tx.upsert('task_option', id, values);",
      'sql: `SELECT option_id FROM task_option WHERE task_id = ?`,',
      'sql: `SELECT t.id FROM task t JOIN task_option o ON o.task_id = t.id`,',
      'await t.storage.mutate([{ type: "upsert", table: "task_option", id, values }]);',
      '// its live `task_option` rows, as writeOptionRows(tx, ctx, slot) writes them; task_options = 1; my_task_option = 2;',
    ].join('\n');
    expect(scanFile('packages/core/src/properties.ts', text, sig).hits.map((h) => h.line)).toEqual([1, 2, 3, 4]);
    expect(scanFile('apps/app/src/store.ts', text, sig).hits.map((h) => h.line)).toEqual([1, 2, 3, 4]);
    for (const owner of [
      'packages/core/src/task-options.ts',
      'packages/core/src/tasks-view.ts',
      'packages/storage/src/adapter.ts',
    ])
      expect(signaturesFor(owner, sig)).toEqual([]);
  });

  it("count each tool's reasoned exceptions by the rule they set aside", () => {
    const text = [
      "// eslint-disable-next-line max-params, complexity -- a callback signature we don't own",
      '/* stylelint-disable-next-line no-descending-specificity -- the hover state must win */',
      '// jscpd:ignore-start -- two parsers that only look alike',
      '// eslint-disable-next-line max-params',
      '// eslint-disable-next-line -- a blanket one, still counted',
      '/* eslint max-lines: ["error", { "max": 512 }] -- a file\'s own limit at its count (R-495 review F1) */',
      '/* eslint-env node */',
    ].join('\n');
    expect(suppressions('a.ts', text).map((h) => `${h.line} ${h.rule}`)).toEqual([
      '1 eslint/max-params',
      '1 eslint/complexity',
      '2 stylelint/no-descending-specificity',
      '3 dup/jscpd',
      '5 eslint/(every rule)',
      '6 eslint/max-lines',
    ]);
  });

  it('flag a suppression or an exception that gives no reason', () => {
    const text = [
      '// eslint-disable-next-line max-params',
      '// eslint-disable-next-line max-params -- an adapter for a callback signature',
      '// arch-exception(plural):',
      '// arch-exception(plural): fine here',
      '/* eslint max-lines: ["error", { "max": 512 }] */',
      '/* eslint max-lines: ["error", { "max": 512 }] -- a file\'s own limit at its count */',
    ].join('\n');
    const rules = scanFile('scripts/x.ts', text, SIGNATURES).hits.map((h) => `${h.line} ${h.rule}`);
    expect(rules).toEqual([
      '1 owner/suppression-without-reason',
      '3 owner/exception-without-reason',
      '5 owner/suppression-without-reason',
    ]);
  });

  it('name an owner for every signature, and the owner path appears in docs/owners.md or is a test helper', async () => {
    const { readFileSync } = await import('node:fs');
    const guide = readFileSync(join(REPO_ROOT, 'docs/owners.md'), 'utf8');
    for (const s of SIGNATURES) {
      expect(s.owner.length).toBeGreaterThan(0);
      for (const path of s.allowed) {
        const named =
          guide.includes(path) ||
          guide.includes(path.replace(/^packages\/(\w+)\/src\//, '$1/')) ||
          path.startsWith('scripts/') ||
          path.startsWith('tests/');
        expect(named, `${s.id}: ${path} isn't named in docs/owners.md`).toBe(true);
      }
    }
  });
});

describe('reviews of the code as a whole (ADR 046, ADR 170)', async () => {
  const {
    lastReviewDate,
    newestReview,
    phaseExitProblem,
    productCommits,
    PRODUCT_COMMITS_PER_REVIEW,
    reportFindings,
    reviewedUpTo,
    scopedReview,
    scopedReviewState,
  } = await import('./periodic');

  it('lets a phase end only after an exit review dated on or after the day it began; a scoped review is no exit review', () => {
    expect(phaseExitProblem('2026-10-01', '2026-10-01')).toBeNull();
    expect(phaseExitProblem('2026-10-01', '2026-09-30')).toMatch(/dated 2026-10-01 or later/);
    expect(phaseExitProblem('2026-10-01', null)).toMatch(/the last is none/);
    expect(
      lastReviewDate([
        'prompt.md',
        '2026-09-20-architecture-review.md',
        '2026-10-01-architecture-review.md',
        '2026-10-01-decisions.md',
        '2026-10-09-scoped-review.md',
      ]),
    ).toBe('2026-10-01');
    expect(lastReviewDate(['prompt.md'])).toBeNull();
  });

  it("finds the newest review of either kind, a scoped one after an exit's of the same day, and the commit it reviewed up to", () => {
    expect(
      newestReview([
        '2026-10-20-architecture-review.md',
        '2026-10-25-scoped-review.md',
        '2026-10-01-decisions.md',
        'prompt.md',
      ]),
    ).toBe('2026-10-25-scoped-review.md');
    expect(newestReview(['2026-10-25-scoped-review.md', '2026-10-25-architecture-review.md'])).toBe(
      '2026-10-25-scoped-review.md',
    );
    expect(newestReview(['2026-10-30-architecture-review.md', '2026-10-25-scoped-review.md'])).toBe(
      '2026-10-30-architecture-review.md',
    );
    expect(
      newestReview([
        '2026-10-22-scoped-review.md',
        '2026-10-22-scoped-review-2.md',
        '2026-10-22-architecture-review.md',
      ]),
    ).toBe('2026-10-22-scoped-review-2.md'); // R-239: a second the same day
    expect(newestReview(['2026-10-22-scoped-review-10.md', '2026-10-22-scoped-review-2.md'])).toBe(
      '2026-10-22-scoped-review-10.md',
    );
    expect(newestReview(['prompt.md', 'commit-review.md'])).toBeNull();
    expect(reviewedUpTo('# Scoped review\n\nReviewed up to: `0c71825e`.\n')).toBe('0c71825e');
    expect(reviewedUpTo('Reviewed up to: 49386129ab')).toBe('49386129ab');
    expect(reviewedUpTo('Line numbers refer to 0c71825e.')).toBeNull();
  });

  it("counts the commits that change product code, but not a review's fixes or docs-only commits", () => {
    expect(
      productCommits([
        { subject: 'fix: the banner only for this window', paths: ['packages/storage/src/evolu/faults.ts'] },
        { subject: 'fix: review F1-F4 of 49bbd5c (…)', paths: ['packages/storage/src/evolu/node.ts'] },
        { subject: 'feat(ui)!: review mode for drafts', paths: ['packages/ui/src/logic/draft.ts'] }, // "review" as a word, not a review's fix
        { subject: 'docs: the handoff', paths: ['docs/progress.md'] },
        { subject: 'build: the review gate', paths: ['scripts/review/lib.ts'] }, // tooling, not product code (`isCode`)
        { subject: 'docs: review note F1 of 51e5dfb (…)', paths: ['packages/core/src/commands/toasts.ts'] },
        { subject: 'fix(steering): review notes N1–N3 of eb2191d: …', paths: ['packages/core/src/context.ts'] },
        { subject: "fix: review 2's F1 of 3f75a9d (…)", paths: ['apps/app/src/store.ts'] },
      ]),
    ).toBe(2);
  });

  it('leaves out a commit that fixes the last report’s own findings, by their ids as words (ADR 170, amended 2026-11-15)', () => {
    const findings = reportFindings(
      '# Scoped review\n\n#### R-477 Core still takes a day formatter\n- **Status:** open\n\n#### R-483 The panel’s boxes\nSee R-12.\n',
    );
    expect([...findings]).toEqual(['R-477', 'R-483']); // a finding named in a body isn't the report's
    const code = ['packages/core/src/reminders.ts'];
    expect(
      productCommits(
        [
          { subject: 'refactor: R-477: core shows a day itself', paths: code },
          { subject: 'refactor: R-481, R-483, R-484: the panel', paths: code }, // one of its ids is enough
          { subject: 'fix: R-48 the old one', paths: code }, // not R-483
          { subject: 'feat: R-500: something new', paths: code },
          { subject: 'docs: R-477 noted', paths: ['docs/progress.md'] },
        ],
        findings,
      ),
    ).toBe(2);
  });

  it('is due at 6 product commits, and says what it is missing when the last report names no commit', () => {
    const last = { file: '2026-10-20-architecture-review.md', upTo: '0c71825e' };
    expect(scopedReviewState(last, PRODUCT_COMMITS_PER_REVIEW - 1)).toEqual({
      reminder: null,
      line: '5 product commit(s) since docs/reviews/2026-10-20-architecture-review.md (up to 0c71825e); a scoped review is due at 6 (ADR 170), and `npm run perf:sweep` with it (ADR 186)',
    });
    expect(scopedReviewState(last, PRODUCT_COMMITS_PER_REVIEW).reminder).toMatch(
      /a scoped review is due: 6 product commit.*`npm run perf:sweep` alone, then/,
    );
    expect(scopedReviewState({ ...last, upTo: null }, null).reminder).toMatch(/names no `Reviewed up to:` commit/);
    expect(scopedReviewState(last, null).reminder).toMatch(/isn't in this history/);
    expect(scopedReviewState(null, null).reminder).toMatch(/no review of the code as a whole/);
  });

  it('reads the newest report in a repo and counts from its commit (ADR 170)', async () => {
    const { mkdirSync, writeFileSync } = await import('node:fs');
    const { join } = await import('node:path');
    const { execFileSync } = await import('node:child_process');
    const { testDir } = await import('../../tests/setup/test-dir');
    const repo = testDir('reviews');
    const run = (...args: string[]) => execFileSync('git', args, { cwd: repo, encoding: 'utf8' }).trim();
    run('init', '-q');
    run('config', 'user.email', 'test@example.com');
    run('config', 'user.name', 'test');
    mkdirSync(join(repo, 'docs/reviews'), { recursive: true });
    mkdirSync(join(repo, 'packages/core/src'), { recursive: true });
    const commit = (path: string, subject: string, content = subject) => {
      writeFileSync(join(repo, path), content);
      run('add', '-A');
      run('commit', '-q', '-m', subject);
      return run('rev-parse', 'HEAD');
    };
    const base = commit('docs/reviews/2026-10-01-architecture-review.md', 'docs: the exit review');
    commit('docs/reviews/2026-10-01-architecture-review.md', 'docs: its commit', `Reviewed up to: \`${base}\`\n`);
    commit('packages/core/src/a.ts', 'feat: a');
    commit('packages/core/src/a.ts', 'fix: review F1 of a');
    commit('packages/core/src/b.ts', 'feat: b');
    expect(scopedReview(repo).line).toBe(
      `2 product commit(s) since docs/reviews/2026-10-01-architecture-review.md (up to ${base}); a scoped review is due at 6 (ADR 170), and \`npm run perf:sweep\` with it (ADR 186)`,
    );
  });
});

describe('what the baseline may hold (ADR 046)', async () => {
  const { freshRaises, maxCounts, raiseProblems, unjustifiedRaises } = await import('./allowance');
  const committedBaseline: Counts = { 'eslint/complexity': { 'store.ts': 10 } };

  it("lets no count rise per rule and file, so an allowance can't be shifted to another file", () => {
    expect(unjustifiedRaises({ 'eslint/complexity': { 'store.ts': 9 } }, committedBaseline, [])).toEqual([]);
    expect(
      unjustifiedRaises({ 'eslint/complexity': { 'store.ts': 6, 'state/drag.ts': 4 } }, committedBaseline, [])[0],
    ).toMatch(/state\/drag.ts: 4 .* 0 committed/);
    expect(unjustifiedRaises({ 'eslint/no-empty': { 'a.ts': 1 } }, committedBaseline, [])[0]).toMatch(
      /eslint\/no-empty in a.ts: 1 .* 0 committed/,
    );
  });

  it('allows a raise only when a new raise cites an accepted ADR that names the rule', () => {
    expect(
      unjustifiedRaises({ 'eslint/no-empty': { 'a.ts': 1 } }, committedBaseline, [
        { rule: 'eslint/no-empty', adr: '047', date: 'd' },
      ]),
    ).toEqual([]);
    const raise = { rule: 'eslint/no-empty', adr: '047', date: 'd' };
    expect(raiseProblems(raise, null)).toEqual(["ADR 047 doesn't exist"]);
    expect(raiseProblems(raise, '- Status: proposed\nabout eslint/no-empty')).toEqual(["ADR 047 isn't accepted"]);
    expect(raiseProblems(raise, '- Status: accepted (by owner)\nabout something else')).toEqual([
      "ADR 047 doesn't name eslint/no-empty",
    ]);
    expect(raiseProblems(raise, '- Status: accepted (by owner)\nwe adopt eslint/no-empty')).toEqual([]);
    expect(raiseProblems(raise, '- Status: **accepted (by owner)**\nwe adopt eslint/no-empty')).toEqual([]); // the bold form
    expect(raiseProblems(raise, '- Status: **proposed**\nwe adopt eslint/no-empty')).toEqual([
      "ADR 047 isn't accepted",
    ]);
    const lines = { rule: 'eslint/max-lines', adr: '047', date: 'd' };
    expect(raiseProblems(lines, '- Status: accepted (by owner)\nwe raise `eslint/max-lines-per-function`')).toEqual([
      "ADR 047 doesn't name eslint/max-lines",
    ]);
    expect(raiseProblems(lines, '- Status: accepted (by owner)\nwe raise `eslint/max-lines` for store.ts')).toEqual([]);
  });

  it("during a merge, takes the larger of the two parents' counts", () => {
    expect(maxCounts({ r: { a: 3 } }, { r: { a: 1, b: 4 } })).toEqual({ r: { a: 3, b: 4 } });
  });

  it('a baseline with conflict markers says how to resolve it; the raises checked are only the ones this change adds (R-165)', () => {
    expect(parseBaseline('{"r":{"a":1}}', 'x')).toEqual({ r: { a: 1 } });
    expect(() => parseBaseline('{\n<<<<<<< HEAD\n', 'the committed baseline')).toThrow(
      /the committed baseline has merge-conflict markers.*arch:ratchet/,
    );
    const old = { rule: 'eslint/no-empty', adr: '047', date: '2026-10-01' };
    const added = { rule: 'eslint/complexity', adr: '160', date: '2026-10-20' };
    expect(freshRaises([old], [old, added])).toEqual([added]);
    expect(freshRaises([old], [{ ...old, date: '2026-10-02' }])).toHaveLength(1); // the same rule raised again is a new raise
  });

  it('a count below the baseline is slack to lower in the same commit; at or above it, none (R-165)', () => {
    expect(belowBaseline({ r: { a: 2 } }, { r: { a: 1 } })).toBe(true);
    expect(belowBaseline({ r: { a: 2 } }, { r: { a: 2 } })).toBe(false);
    expect(belowBaseline({ r: { a: 2 } }, { r: { a: 3 } })).toBe(false);
    expect(belowBaseline({ r: { a: 2 } }, {})).toBe(true); // a rule gone from a file
  });
});
