// docs/generated/export-format.md: the export format's public reference (ADR 265), from the spec's tables, setting keys
// and *Reading an export* (docs/spec/data-model.md, [EXP-01]) and the values the app's own readers know. Written for a
// reader outside the project: the spec's ids, ADR numbers and links into the spec are taken out.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { DATE_WORDS, fixedWords, OPTION_COLORS, PROPERTY_TYPES } from '../../packages/filter/src/index';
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
  const ref = String.raw`(?:\[[A-Z]+-\d+\]|ADR \d+(?:'s)?(?: (?:decision|section) [\w.]+)?|[A-Z]-?\d+|OQ-\d+|phase \d+|Phase \d+)`;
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

/** A table's section for a reader: what it is and its columns, without the spec's rules about the app (`- **[ID]**`). */
const tableSection = (spec: string, table: string): string =>
  forReaders(
    specSection(spec, `\`${table}\``)
      .split('\n')
      .filter((line) => !line.startsWith('- **['))
      .join('\n')
      .replace(/\n{3,}/g, '\n\n')
      .trim(),
  );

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
  ['`task.status`', fixedWords('status') ?? []],
  ['`property_def.type`', PROPERTY_TYPES],
  ['an option\u2019s `color` in `property_def.options`', OPTION_COLORS],
  ['`task.recurrence`\u2019s `from`', REPEAT_FROMS],
  ['`task.recurrence`\u2019s `anchor`', DATE_WORDS],
];

function generateExportFormatDoc(spec: string): string {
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
  ].join('\n');
}

export const generateExportFormat = (): string =>
  generateExportFormatDoc(readFileSync(join(REPO_ROOT, 'docs/spec/data-model.md'), 'utf8'));
