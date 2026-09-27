// docs/generated/filter-grammar.md: the Peggy grammar plus the spec examples in canonical form.
import { readFileSync } from 'node:fs';
import { formatFilter, parseFilter, type SchemaContext } from '../../packages/filter/src/index';

// A demo schema so the examples resolve (the real one comes from the user's properties).
const demo: SchemaContext = {
  properties: [
    { id: 'priority', key: 'priority', type: 'select', options: ['P1', 'P2', 'P3', 'P4'].map((l) => ({ id: l, label: l })) },
    { id: 'energy', key: 'energy', type: 'select', options: ['high', 'medium', 'low'].map((l) => ({ id: l, label: l })) },
    { id: 'estimate', key: 'estimate', type: 'duration' },
  ],
  tasks: { idsByTitle: (t) => (t === 'Todo app' ? ['todo-app'] : []), titleOf: (id) => (id === 'todo-app' ? 'Todo app' : undefined) },
};

const EXAMPLES = [
  'do <= today & open',
  'do in this_week & open & (#work | #vps | priority >= P2)',
  'under:"Todo app" & !done',
  'deadline within next 7d',
  'estimate < 60m & energy = high',
  'no do & no parent            # Inbox',
  'done | cancelled',
  'tags has_any [work, "deep work"] & !(#someday)',
  'do_date >= today-3d & due in next_week',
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
    'Text uses short aliases for some built-in fields: `do` = `do_date`, `due` = `due_date`, `parent` = `parent_id`,',
    '`created` = `created_at`, `updated` = `updated_at`, `completed` = `completed_at`. Canonical names are also accepted.',
    '',
    '## Grammar',
    '',
    '```peggy',
    readFileSync(grammarPath, 'utf8').trimEnd(),
    '```',
    '',
  ].join('\n');
}
