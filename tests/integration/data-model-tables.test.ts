import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { SCHEMA } from '../../packages/storage/src/schema';
import { REPO_ROOT } from '../../scripts/lib/paths';

// docs/spec/data-model.md lists each synced table's columns, as a table or a one-line list; SCHEMA is what is stored
// (R-179). The two must name the same columns: the spec's are SCHEMA's, with `id`, `isDeleted` and Evolu's `updatedAt`.

const SPEC = readFileSync(join(REPO_ROOT, 'docs/spec/data-model.md'), 'utf8');
/** Evolu's own columns the spec may name: every row has `id` and `isDeleted`; `updatedAt` is optional. */
const ALWAYS = ['id', 'isDeleted'];
const OPTIONAL = ['updatedAt'];

/** The columns the spec's section `## \`table\`` names: a table's first cells, or the line in backticks after the heading. */
function specColumns(table: string): string[] {
  const section = SPEC.split(/^## /m)
    .find((s) => s.startsWith(`\`${table}\`\n`))
    ?.replace(/^.*\n/, ''); // without the heading
  if (section === undefined) return [];
  const rows = [...section.matchAll(/^\| ([^|]+) \|/gm)]
    .map((m) => (m[1] ?? '').trim())
    .filter((c) => c !== 'column' && !/^-+$/.test(c));
  const listed = rows.length ? rows.join(', ') : (/^`([^`]+)`/m.exec(section)?.[1] ?? '');
  return listed
    .replace(/\([^)]*\)/g, '')
    .split(',')
    .map((c) => c.trim())
    .filter(Boolean);
}

describe('docs/spec/data-model.md’s tables are SCHEMA’s (R-179)', () => {
  it.each(Object.keys(SCHEMA))('%s', (table) => {
    const listed = specColumns(table);
    const stored = Object.keys(SCHEMA[table as keyof typeof SCHEMA]);
    expect(listed.filter((c) => !OPTIONAL.includes(c)).sort()).toEqual([...ALWAYS, ...stored].sort());
  });
});
