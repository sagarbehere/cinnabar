import { globSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { isTestCode } from '../../../../scripts/lib/paths';

// R-177: every refusal of an operation is a rule the spec states. The catalogue is derived from the operations
// themselves: each text a `new CoreError(…)` gives (a string, a template's longest fixed part, either arm of a
// ternary; an identifier is a `…Problem`'s result, which the second catalogue holds), and each exported write check.
// RULES names the spec ID of each, or why it is no rule; a refusal's text must appear in a test file that names its ID.

const REPO = fileURLToPath(new URL('../../../..', import.meta.url));
const OPERATIONS = globSync('packages/core/src/operations/*.ts', { cwd: REPO }).filter((f) => !isTestCode(f));
const read = (f: string) => readFileSync(join(REPO, f), 'utf8');

/** The longest fixed part of a string or template literal's body: what a test's expected text quotes. */
const fixedPart = (body: string) => body.split(/\$\{[^}]*\}/).reduce((a, b) => (b.trim().length > a.length ? b.trim() : a), '');

/** Every refusal text of the operations, by its fixed part. */
function refusalTexts(): string[] {
  const texts = new Set<string>();
  for (const f of OPERATIONS) {
    for (const [, argument] of read(f).matchAll(/new CoreError\((.*)\);/g)) {
      for (const [, , body] of (argument ?? '').matchAll(/(['`])((?:\\.|(?!\1).)*)\1/g)) texts.add(fixedPart(body ?? ''));
    }
  }
  return [...texts].filter((t) => t.length > 3).sort(); // an argument's own literals, such as plural()'s 'task', are no text
}

/** Every write check the operations export (`…Problem`, `…Problems`). */
const writeChecks = (): string[] =>
  OPERATIONS.flatMap((f) => [...read(f).matchAll(/^export (?:async )?(?:function|const) (\w+Problems?)\b/gm)].map((m) => m[1] as string)).sort();

/** Each refusal's rule: a spec ID, or `no rule: <why>`. */
const RULES: Record<string, string> = {
  // texts
  'This account already has tasks; use merge instead.': 'EXP-02',
  'A property with key "': 'DATA-11',
  '; change those first.': 'PROP-26',
  'needs “convert values”.': 'PROP-09',
  'can’t be inherited.': 'DATA-31',
  'Only a property with a valid key can be set with P.': 'PROP-23',
  '” isn’t a field': 'AGENT-12',
  'A task can’t be dropped onto itself.': 'TREE-03',
  'Tasks can’t be moved to “': 'DROP-07',
  'isn’t a multi-select property.': 'no rule: the agent names a property by id, and a pane offers this only for a multi-select',
  'with { add, remove }: a whole list would undo a change another device made meanwhile.': 'AGENT-16',
  'A task’s status changes by completing or reopening it.': 'AGENT-12',
  'That task doesn’t exist.': 'no rule: an id that names no live task, from a stale target or the agent',
  'There’s no task above to indent under.': 'CMD-08',
  'The task is already at the top level.': 'CMD-08',
  'Tasks move among their siblings only in a view sorted by hand.': 'CMD-09',
  'This view was made by a newer version, which can reset it.': 'VIEW-02',
  'Only built-in views can be reset to their defaults.': 'VIEW-02',
  // write checks
  groupNameProblem: 'DATA-44',
  importProblems: 'EXP-09',
  propertyDefProblem: 'DATA-11',
  viewShapeProblem: 'VIEW-19',
};

const SPEC = globSync('docs/spec/*.md', { cwd: REPO }).map(read).join('\n');
const TESTS = globSync('{packages,apps,tests}/**/*.test.ts', { cwd: REPO, exclude: (f) => f === 'node_modules' }).map(read);

describe('every refusal of an operation is a spec rule (R-177)', () => {
  it('each refusal text and write check has a rule, and no rule is left over', () => {
    const catalogue = [...refusalTexts(), ...writeChecks()];
    expect(catalogue.filter((c) => !(c in RULES)), 'a refusal with no rule: name its spec ID in RULES (write the spec line first), or say why it is none').toEqual([]);
    expect(Object.keys(RULES).filter((r) => !catalogue.includes(r)), 'a rule for a refusal no operation gives').toEqual([]);
  });

  it('each rule’s spec ID is in the spec, and a test naming it expects the refusal’s text', () => {
    const rules = Object.entries(RULES).filter(([, rule]) => !rule.startsWith('no rule: '));
    expect(rules.filter(([, id]) => !SPEC.includes(`**[${id}]**`)).map(([c, id]) => `${c}: ${id}`), 'not a spec ID').toEqual([]);
    const texts = rules.filter(([c]) => !/^\w+Problems?$/.test(c));
    expect(texts.filter(([text, id]) => !TESTS.some((t) => t.includes(text) && t.includes(`[${id}]`))).map(([c, id]) => `${c}: ${id}`), 'no test names the ID and expects the text').toEqual([]);
  });

  it('reads every form a refusal is written in: a string, a template, a ternary’s arms', () => {
    const texts = refusalTexts();
    expect(texts).toContain('That task doesn’t exist.'); // a string
    expect(texts).toContain('; change those first.'); // a template's longest fixed part
    expect(texts).toContain('This view was made by a newer version, which can reset it.'); // a ternary's arms
    expect(texts).toContain('Only built-in views can be reset to their defaults.');
    expect(texts).not.toContain('task'); // plural()'s word inside a template is no text
  });
});
