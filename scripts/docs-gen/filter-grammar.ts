// docs/generated/filter-grammar.md: the Peggy grammar plus the spec examples in canonical form.
import { readFileSync } from 'node:fs';
import {
  asPropId,
  asPropKey,
  BUILTIN_FIELDS,
  formatFilter,
  parseFilter,
  type SchemaContext,
} from '../../packages/filter/src/index';
import { FIXTURE_PROPERTIES } from '../../packages/filter/src/testing';

// A demo schema so the examples resolve (the real one comes from the user's properties): the
// fixture's properties (ADR 050).
const demo: SchemaContext = {
  properties: FIXTURE_PROPERTIES.map((p) => ({
    id: asPropId(p.key),
    key: asPropKey(p.key),
    type: p.type,
    ...(p.options ? { options: p.options.map((l) => ({ id: l, label: l })) } : {}),
  })),
  tasks: {
    idsByTitle: (t) => (t === 'Todo app' ? ['todo-app'] : []),
    titleOf: (id) => (id === 'todo-app' ? 'Todo app' : undefined),
  },
};

const EXAMPLES = [
  'do <= today & open',
  'do in this week & open & (#work | #vps | priority >= P2)',
  'due <= fri & completed in last month',
  'do = today+2w | deadline within next 1m',
  'due <= this week & completed in 2026-10-01..today',
  'under:"Todo app" & !done',
  'deadline within next 7d',
  'estimate < 60m & energy = high',
  'no do & no parent            # Inbox',
  'open | done',
  'tags has_any [work, "deep work"] & !(#someday)',
  'do_date >= today-3d & due in next_week', // the underscore form, read and written with a space (ADR 221)
];

export function generateFilterGrammar(grammarPath: string): string {
  const rows = EXAMPLES.map((text) => {
    const r = parseFilter(text, demo);
    if (!r.ok) throw new Error(`grammar example does not parse: ${text}: ${r.error.message}`);
    const canonical = formatFilter(r.filter, demo);
    return `| \`${text.replace(/\|/g, '\\|')}\` | \`${canonical.replace(/\|/g, '\\|')}\` |`;
  });
  return [
    'The text syntax of filters. Parsing resolves field aliases, property keys, select labels, tags,',
    'durations and task titles (`under:"Title"`) against the user\'s data; `formatFilter` writes the',
    'canonical form ([FILT-05], [FILT-06]).',
    '',
    '## Examples',
    '',
    '| Input | Canonical form |',
    '|---|---|',
    ...rows,
    '',
    '## Field aliases',
    '',
    `Text uses short aliases for some built-in fields: ${BUILTIN_FIELDS.filter((f) => f.alias !== f.name)
      .map((f) => `\`${f.alias}\` = \`${f.name}\``)
      .join(', ')}.`,
    'Canonical names are also accepted.',
    '',
    '## Grammar',
    '',
    '```peggy',
    readFileSync(grammarPath, 'utf8').trimEnd(),
    '```',
    '',
  ].join('\n');
}
