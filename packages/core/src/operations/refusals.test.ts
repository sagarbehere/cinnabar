import { globSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { withoutComments } from '../../../../scripts/lib/comments';
import { isTestCode } from '../../../../scripts/lib/paths';

// R-177: every refusal of an operation is a rule the spec states. The catalogue is derived from the operations
// themselves, comments left out: each text a `new CoreError(…)` gives (a string, a template's longest fixed part, either
// arm of a ternary, or the literals of a `…Text` function of core's it calls), each text a write check of theirs returns (`…Problem`, `…Problems`, exported or not), and every
// sentence of the import's checks (`import-checks.ts`, a table rather than functions). A check
// the operations ask of another module (`keyProblem`, `propertyTypeProblem`, `settingProblem`, `viewProblems`) is that
// module's rule, held by stored-readers.test.ts and its own spec ID (D22). RULES names the spec ID of each text, or why
// it is no rule; a refusal's text must appear in a test file that names its ID.

const REPO = fileURLToPath(new URL('../../../..', import.meta.url));
const OPERATIONS = globSync('packages/core/src/operations/*.ts', { cwd: REPO }).filter((f) => !isTestCode(f));
const read = (f: string) => readFileSync(join(REPO, f), 'utf8');
/** A source without its comments (a `//` inside a string is no comment in these files). */
const code = (f: string) => withoutComments(read(f));

/** The longest fixed part of a string or template literal's body: what a test's expected text quotes. */
const fixedPart = (body: string) =>
  body.split(/\$\{[^}]*\}/).reduce((a, b) => (b.trim().length > a.length ? b.trim() : a), '');
/** A title named through `quotedTitle` (B-109) reads as the quote it opens: `A value on ${quotedTitle(…)}` is the label `A value on “`. */
const opened = (body: string) => body.replace(/\$\{quotedTitle\(/g, '“${quotedTitle(');
const literals = (text: string) =>
  [...text.matchAll(/(['`])((?:\\.|(?!\1)[^\n])*)\1/g)].map((m) => fixedPart(opened(m[2] ?? '')));
/** A fixed part without the quote marks and punctuation a template leaves around it (`”: It names no option.`). */
const trimmed = (t: string) => t.replace(/^[^\p{L}]+/u, '');
/**
 * A sentence, not a word an argument passes (plural()'s 'task', a fallback title such as 'a task') or the code of a template
 * nested in another (`table === 'task' ?`).
 */
const isText = (t: string) => t.includes(' ') && t.length > 8 && /^\p{L}/u.test(t) && !/ [=!]==? /.test(t);
/** An import check's label before the row's name (`Sidebar group “`), which every one of its refusals starts with. */
const isLabel = (t: string) => t.endsWith('“');
/** The file whose every sentence is a refusal: an import's checks of each row ([EXP-09]), a table of arrows and templates. */
const IMPORT_CHECKS = 'packages/core/src/operations/import-checks.ts';

/** The bodies of the functions a file declares under `name`: a function's to its closing brace, an arrow's to the `;` ending it. */
function bodies(source: string, name: string): string[] {
  const lines = source.split('\n');
  const declares = new RegExp(`^(export )?(async )?(function|const) ${name}\\b`);
  return lines.flatMap((line, i) => {
    if (!declares.test(line)) return [];
    let end = i;
    if (line.trimEnd().endsWith('{')) while (end < lines.length && !/^};?$/.test(lines[end] ?? '')) end++;
    else while (end < lines.length && !(lines[end] ?? '').trimEnd().endsWith(';')) end++;
    return [lines.slice(i, end + 1).join('\n')];
  });
}

/** The operations' sources, and core's modules beside them, where a refusal's sentence may be kept beside its state's owner. */
const OPERATION_SOURCES = OPERATIONS.map(code);
const CORE = globSync('packages/core/src/*.ts', { cwd: REPO })
  .filter((f) => !isTestCode(f))
  .map(code);

/** Each `…Text` function a refusal of `source` calls for its sentence (one the UI shows too, [PROP-26]), with its bodies found. */
function textCalls(source: string): { name: string; found: string[] }[] {
  return [...source.matchAll(/new CoreError\(([\s\S]*?)\);/g)].flatMap(([, argument]) =>
    [...(argument ?? '').matchAll(/\b(\w+Text)\(/g)].map(([, name]) => ({
      name: name ?? '',
      found: [...OPERATION_SOURCES, ...CORE].flatMap((s) => bodies(s, name ?? '')),
    })),
  );
}

/** Every refusal text of the operations, by its fixed part. */
function refusalTexts(): string[] {
  const texts = new Set<string>();
  for (const f of OPERATIONS) {
    const source = code(f);
    // a call the formatter broke over lines included: its arguments up to the `);` that ends the statement
    for (const [, argument] of source.matchAll(/new CoreError\(([\s\S]*?)\);/g))
      for (const t of literals(argument ?? '')) texts.add(t);
    for (const { found } of textCalls(source)) for (const t of found.flatMap(literals)) texts.add(t);
    if (f === IMPORT_CHECKS) for (const t of literals(source)) if (!isLabel(trimmed(t))) texts.add(t);
    for (const body of bodies(source, '\\w+Problems?')) for (const t of literals(body)) texts.add(t);
  }
  return [...texts].map(trimmed).filter(isText).sort();
}

/** Each refusal's rule: a spec ID, or `no rule: <why>`. */
const RULES: Record<string, string> = {
  // texts
  'This account already has tasks; use merge instead.': 'EXP-02',
  'has no repeat to skip.': 'DATA-61',
  'has no repeat to remove.': 'DATA-61',
  'A property with key "': 'DATA-11',
  'change those first.': 'PROP-26',
  'needs “convert values”.': 'PROP-09',
  'can’t be inherited.': 'DATA-31',
  'At least one day is a workday.': 'DATA-62',
  'isn’t a weekday (MO to SU).':
    'no rule: a day the agent or an import names that is no weekday; Settings offers only the seven',
  'can’t be a chip.': 'PROP-13',
  'Only a property with a valid key can be set with P.': 'PROP-23',
  'isn’t a field': 'AGENT-12',
  'A task can’t be dropped onto itself.': 'TREE-03',
  'Tasks can’t be moved to “': 'DROP-07',
  'isn’t a multi-select property.':
    'no rule: the agent names a property by id, and a pane offers this only for a multi-select',
  'with { add, remove }: a whole list would undo a change another device made meanwhile.': 'AGENT-16',
  'A task’s status changes by completing or reopening it.': 'AGENT-12',
  'needs the value you read for': 'AGENT-23',
  'leave it out of expected.': 'AGENT-23',
  'A view has no field': 'AGENT-23',
  'Set a repeat in a call of its own, without other fields.': 'AGENT-23',
  'Give notes or notes_append, one of them.': 'AGENT-23',
  'That task doesn’t exist.': 'no rule: an id that names no live task, from a stale target or the agent',
  'There’s no task above to indent under.': 'CMD-08',
  'The task is already at the top level.': 'CMD-08',
  'Tasks move among their siblings only in a view sorted by hand.': 'CMD-09',
  'This view was made by a newer version, which can reset it.': 'VIEW-02',
  'Only built-in views can be reset to their defaults.': 'VIEW-02',
  // what the write checks return
  'can’t be a property key.': 'DATA-26',
  // an import's own refusals
  'It has no creation time.': 'DATA-35',
  'It names no option.': 'DATA-40',
  'It is listed twice in the file.': 'EXP-09',
  'the tag #': 'EXP-09', // R-248: how a refusal names a task's tag
  'isn’t under the id this app gives it.': 'EXP-09', // R-248
  'This file can’t be imported: it has': 'EXP-09',
  'A property needs a name.': 'DATA-11',
  'Every option needs a label.': 'DATA-11',
  'Two options can’t both be called “': 'PROP-02',
  "An option's color must be one of": 'DATA-12',
  'A view needs a name.': 'VIEW-19',
  'A view is shown as a list; this one names another layout.': 'VIEW-07',
  'A group needs a name.': 'DATA-44',
  'That sidebar group doesn’t exist.': 'DATA-66',
};

const SPEC = globSync('docs/spec/*.md', { cwd: REPO }).map(read).join('\n');
const TESTS = globSync('{packages,apps,tests}/**/*.test.ts', { cwd: REPO, exclude: (f) => f === 'node_modules' }).map(
  (f) => read(f).replace(/\\'/g, "'"),
); // an escaped quote in a test reads as the text's own

describe('every refusal of an operation is a spec rule (R-177)', () => {
  it('each refusal text has a rule, and no rule is left over', () => {
    const catalogue = refusalTexts();
    expect(
      catalogue.filter((c) => !(c in RULES)),
      'a refusal with no rule: name its spec ID in RULES (write the spec line first), or say why it is none',
    ).toEqual([]);
    expect(
      Object.keys(RULES).filter((r) => !catalogue.includes(r)),
      'a rule for a refusal no operation gives',
    ).toEqual([]);
  });

  it('each rule’s spec ID is in the spec, and a test naming it expects the refusal’s text', () => {
    const rules = Object.entries(RULES).filter(([, rule]) => !rule.startsWith('no rule: '));
    expect(
      rules.filter(([, id]) => !SPEC.includes(`**[${id}]**`)).map(([c, id]) => `${c}: ${id}`),
      'not a spec ID',
    ).toEqual([]);
    expect(
      rules
        .filter(([text, id]) => !TESTS.some((t) => t.includes(text) && t.includes(`[${id}]`)))
        .map(([c, id]) => `${c}: ${id}`),
      'no test names the ID and expects the text',
    ).toEqual([]);
  });

  it('follows every `…Text` function a refusal calls to its body, so none of its sentences is left out', () => {
    const calls = OPERATIONS.flatMap((f) => textCalls(code(f)));
    expect(calls.map((c) => c.name)).toContain('optionInUseText');
    expect(
      calls.filter((c) => c.found.length === 0).map((c) => c.name),
      'a refusal’s sentence made by a function this test can’t find: keep it in packages/core/src/operations/ or packages/core/src/*.ts',
    ).toEqual([]);
  });

  it('reads every form a refusal is written in: a string, a template, a ternary’s arms, a check’s returned text, a text function’s', () => {
    const texts = refusalTexts();
    expect(texts).toContain('That task doesn’t exist.'); // a string
    expect(texts).toContain('change those first.'); // a template's longest fixed part, in a `…Text` function of core's
    expect(texts).toContain('This view was made by a newer version, which can reset it.'); // a ternary's arms
    expect(texts).toContain('Only built-in views can be reset to their defaults.');
    expect(texts).toContain('Every option needs a label.'); // returned by a check the module keeps to itself
    expect(texts).toContain('A group needs a name.'); // returned by a one-line arrow
    expect(texts).toContain('It names no option.'); // an import check's arrow, inside a template
    expect(texts.filter((t) => t.startsWith('Sidebar group'))).toEqual([]); // an import check's label is no text
    expect(texts).not.toContain('task'); // plural()'s word inside a template is no text
    expect(texts.filter((t) => t.includes('deleted rows'))).toEqual([]); // a comment's words are no text
  });
});
