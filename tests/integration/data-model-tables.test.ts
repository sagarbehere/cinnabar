import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { SETTING_KEY_FORMS } from '../../packages/core/src/settings';
import { SCHEMA } from '../../packages/storage/src/schema';
import { REPO_ROOT } from '../../scripts/lib/paths';

// docs/spec/data-model.md describes each synced table's columns in a table, and the setting keys in one of their own;
// SCHEMA is what is stored. The two must name the same columns: the spec's are SCHEMA's, with `id`, `isDeleted` and
// Evolu's `updatedAt`. Each is stable or internal, as the export format's reference says (ADR 265).

const SPEC = readFileSync(join(REPO_ROOT, 'docs/spec/data-model.md'), 'utf8');
/** Evolu's own columns the spec may name: every row has `id` and `isDeleted`; `updatedAt` is optional. */
const ALWAYS = ['id', 'isDeleted'];
const OPTIONAL = ['updatedAt'];
const STABILITY = ['stable', 'internal'];

/** The body of the spec's section `## <heading>`, without the heading; none when there is no such section. */
const section = (heading: string): string | undefined =>
  SPEC.split(/^## /m)
    .find((s) => s.startsWith(`${heading}\n`))
    ?.replace(/^.*\n/, '');

/** A section's table rows, each as its cells, without the header (its last cell names the stability) and its rule. */
function tableRows(heading: string): string[][] {
  return [...(section(heading) ?? '').matchAll(/^\|(.+)\|$/gm)]
    .map((m) => (m[1] ?? '').split(/(?<!\\)\|/).map((c) => c.trim()))
    .filter((cells) => cells.at(-1) !== 'stability' && !/^-+$/.test(cells[0] ?? '')); // not the header, nor its rule
}

/** The columns a table's section names: each row's first cell, which may name several, `due_time, deadline_time`. */
const specColumns = (table: string): string[] =>
  tableRows(`\`${table}\``).flatMap(([first]) => (first ?? '').split(',').map((c) => c.trim()));

describe('docs/spec/data-model.md’s tables are SCHEMA’s', () => {
  it.each(Object.keys(SCHEMA))('%s', (table) => {
    const stored = Object.keys(SCHEMA[table as keyof typeof SCHEMA]);
    expect(
      specColumns(table)
        .filter((c) => !OPTIONAL.includes(c))
        .sort(),
    ).toEqual([...ALWAYS, ...stored].sort());
  });
});

describe('[EXP-01] every column and setting key is stable or internal (ADR 265)', () => {
  it.each([...Object.keys(SCHEMA).map((t) => `\`${t}\``), 'Setting keys'])('%s', (heading) => {
    const rows = tableRows(heading);
    expect(rows.length).toBeGreaterThan(0);
    expect(rows.filter((cells) => !STABILITY.includes(cells.at(-1) ?? '')).map(([first]) => first)).toEqual([]);
  });

  it('the setting keys are those this version reads, own keys and families, both ways', () => {
    expect(
      tableRows('Setting keys')
        .map(([key]) => key)
        .sort(),
    ).toEqual([...SETTING_KEY_FORMS].sort());
  });
});
