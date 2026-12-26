// docs/generated/export-format.md: the export format's public reference (ADR 265), from the spec's tables, setting keys
// and *Reading an export* (docs/spec/data-model.md, [EXP-01]) and the values the app's own readers know. Written for a
// reader outside the project: the spec's ids, ADR numbers and links into the spec are taken out.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { DATE_WORDS, OPTION_COLORS, PROPERTY_TYPES, STATUS_VALUES } from '../../packages/filter/src/index';
import { APP_VERSION, EXPORT_FORMAT } from '../../packages/core/src/app-info';
import { REPEAT_FROMS } from '../../packages/core/src/recurrence';
import { SYNCED_TABLES } from '../../packages/core/src/tables';
import { REPO_ROOT } from '../lib/paths';

/** The spec's section `## <heading>` (or `### <heading>`), without its heading; throws when there is none. */
function specSection(spec: string, heading: string, level = 2): string {
  const mark = `${'#'.repeat(level)} `;
  const found = spec.split(new RegExp(`^${mark}`, 'm')).find((s) => s.startsWith(`${heading}\n`));
  if (found === undefined) throw new Error(`docs/spec/data-model.md has no section "${mark}${heading}"`);
  return found
    .replace(/^.*\n/, '')
    .split(/^#{2,3} /m)[0]!
    .trim();
}

/**
 * Text for a reader outside the project: a spec id (`[DATA-31]`), an ADR's number, a decision or a reference to another
 * finding goes, with the parentheses or commas it leaves empty; a link into the spec keeps its words.
 */
export function forReaders(text: string): string {
  // a spec id, an ADR (and its decision), a decision, review, question or backlog number, a phase: each a whole word
  const ref = String.raw`(?:\[[A-Z]+-\d+\]|\bADR \d+(?:'s)?(?: (?:decision|section) [\w.]+)?|\b(?:[DRQB]-?|OQ-)\d+\b|\b[Pp]hase \d+\b)`;
  return text
    .replace(/\s*Behaviour[^.]* is specified in \[[^\]]+\]\([^)]+\)\.\s*/g, ' ') // a pointer to the spec's behaviour
    .replace(/\s*\(\[[\w-]+\.md\]\([^)]+\)\)/g, '') // a link to another spec file, in parentheses
    .replace(/\[([^\]]+)\]\((?!https?:)[^)]+\)/g, '$1') // another link into the spec: its words
    .replace(new RegExp(String.raw`\s*\((?:\s*${ref}\s*[,;]?\s*)+\)`, 'g'), '') // a parenthesis of references only
    .replace(new RegExp(String.raw`(?:,\s*|;\s*)?${ref}`, 'g'), '') // a reference among other words
    .replace(/\(\s*[,;]\s*/g, '(')
    .replace(/\s*[,;]\s*\)/g, ')')
    .replace(/(?<!\w)\(\s*\)/g, '') // an emptied parenthesis, not a call's `toISOString()`
    .replace(/ {2,}/g, ' ')
    .replace(/ ([.,;:])/g, '$1')
    .replace(/ +$/gm, '');
}

/**
 * A table's section for a reader: the lines that say what it is, and its columns' table; what follows the table is the
 * spec's about the app (its rules, their history) and stays out.
 */
function tableSection(spec: string, table: string): string {
  const lines = specSection(spec, `\`${table}\``).split('\n');
  const start = lines.findIndex((l) => l.startsWith('|'));
  if (start < 0) throw new Error(`docs/spec/data-model.md's \`${table}\` has no table`);
  const end = lines.findIndex((l, i) => i > start && !l.startsWith('|'));
  return forReaders(
    lines
      .slice(0, end < 0 ? undefined : end)
      .join('\n')
      .trim(),
  );
}

/** The tables in a reader's order: tasks and what hangs on them, then properties, views, groups and settings. */
const READING_ORDER = [
  'task',
  'task_tag',
  'task_prop',
  'task_option',
  'property_def',
  'view',
  'sidebar_group',
  'setting',
];
const inReadingOrder = (tables: readonly string[]): string[] => {
  const rank = (t: string) => (READING_ORDER.includes(t) ? READING_ORDER.indexOf(t) : READING_ORDER.length);
  return [...tables].sort((a, b) => rank(a) - rank(b) || (a < b ? -1 : a > b ? 1 : 0));
};

/** The values a stable column holds that this version reads, from the code that reads them. */
const KNOWN_VALUES: readonly [string, readonly string[]][] = [
  ['`task.status`', STATUS_VALUES],
  ['`property_def.type`', PROPERTY_TYPES],
  ['an option\u2019s `color` in `property_def.options`', OPTION_COLORS],
  ['`task.recurrence`\u2019s `from`', REPEAT_FROMS],
  ['`task.recurrence`\u2019s `anchor`', DATE_WORDS],
];

/**
 * The example file (`docs/spec/export-example.json`, an export the app made, tested to import) as the page shows it: one
 * view of the built-in ones, whose filters would fill the page, the others said to be left out.
 */
function exampleSection(text: string): string[] {
  const file = JSON.parse(text) as { tables: Record<string, unknown[]> };
  const views = file.tables.view!; // the example's test: every table has rows
  const shown = { ...file, tables: { ...file.tables, view: views.slice(0, 1) } };
  return [
    '## An example',
    '',
    `A small account\u2019s export: a task in Someday with a fixed due time (17:00 in New York, so its instant is 22:00 UTC) and a subtask that inherits both and has two options of a multi-select; a task with a tag taken off; a task in the Trash; a property deleted, with its values; a weekly repeat with a subtask, and the done copies of Monday\u2019s occurrence (the series\u2019 and, under it, its subtask\u2019s), the series moved on to Wednesday; \`do_date\` made an inherited field; a sidebar group. ${views.length - 1} of the ${views.length} built-in views are left out here.`,
    '',
    '```json',
    JSON.stringify(shown, null, 2),
    '```',
    '',
  ];
}

function generateExportFormatDoc(spec: string, example: string): string {
  const tables = inReadingOrder(SYNCED_TABLES).map((t) => [`## \`${t}\``, '', tableSection(spec, t), ''].join('\n'));
  return [
    `What an export from Cinnabar ${APP_VERSION} holds, and how to read it without Cinnabar: for a person, a script, or an AI assistant turning it into another app's import.`,
    '',
    '## The file',
    '',
    `One JSON object: \`format\` is \`"${EXPORT_FORMAT}"\`, \`version\` is \`1\`, \`exportedAt\` is when it was made (UTC), and \`tables\` holds each table below as a list of rows, every column of a row by name. Tasks deleted forever are left out; everything else is in it, the Trash and removed rows included.`,
    '',
    forReaders(specSection(spec, 'General rules').split('\n\n')[0]!),
    '',
    '**Stable or internal.** Each column and setting key below is *stable*: its meaning and encoding are promised for this version of the format; or *internal*: there for the app\u2019s own use, to be ignored, and free to change. A column or key not listed here comes from a newer Cinnabar, and is internal until listed.',
    '',
    '**The version** stays `1` while the format only grows: new tables, columns and setting keys, and new values in a stable column, read as *Reading an export* says. It rises when a meaning or an encoding changes, or a stable column stops being written. Every newer Cinnabar imports a version 1 file any released Cinnabar exported, from 0.9.0 on.',
    '',
    '## Reading an export',
    '',
    forReaders(specSection(spec, 'Reading an export', 3).replace(/^.*\n\n/, '')),
    '',
    '## Known values',
    '',
    'The values of a stable column this version knows; another is a newer Cinnabar\u2019s, read as *Reading an export* says.',
    '',
    ...KNOWN_VALUES.map(([what, values]) => `- ${what}: ${values.map((v) => `\`${v}\``).join(', ')}`),
    '- `task.recurrence`\u2019s `rule`: an RFC 5545 recurrence rule (`RRULE`), such as `FREQ=WEEKLY;WKST=MO;BYDAY=MO,WE` (every Monday and Wednesday).',
    '',
    '## Setting keys',
    '',
    forReaders(specSection(spec, 'Setting keys')),
    '',
    ...tables,
    ...exampleSection(example),
  ].join('\n');
}

export const generateExportFormat = (): string =>
  generateExportFormatDoc(
    readFileSync(join(REPO_ROOT, 'docs/spec/data-model.md'), 'utf8'),
    readFileSync(join(REPO_ROOT, 'docs/spec/export-example.json'), 'utf8'),
  );
