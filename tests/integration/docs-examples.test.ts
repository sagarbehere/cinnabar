import { readFileSync } from 'node:fs';
import { beforeAll, describe, expect, it } from 'vitest';
import { parseFilter } from '../../packages/filter/src/index';
import type { CoreContext } from '../../packages/core/src/context';
import { loadSchema, queryTasks, type Schema } from '../../packages/core/src/query';
import { createSqliteAdapter } from '../../packages/storage/src/sqlite-adapter';
import { seedFixture, type Seeded } from '../../packages/core/src/seed';
import { coreOn, fixedClock } from '../../packages/core/src/testing';

// Executable examples: ```filter-example blocks in docs/spec/filters.md.
const examples = [...readFileSync('docs/spec/filters.md', 'utf8').matchAll(/```filter-example\n([\s\S]*?)```/g)].map((m) => {
  const lines = (m[1] ?? '').trim().split('\n');
  const arrow = lines.findIndex((l) => l.startsWith('→'));
  return {
    text: lines.slice(0, arrow).join('\n'),
    expected: (lines[arrow] ?? '').replace('→', '').split(',').map((s) => s.trim()).filter((s) => s && s !== '(none)'),
  };
});

let ctx: CoreContext;
let schema: Schema;
let seeded: Seeded;
beforeAll(async () => {
  const storage = createSqliteAdapter();
  ctx = coreOn(storage, {}, fixedClock()).ctx;
  seeded = await seedFixture(storage);
  schema = await loadSchema(ctx);
});

describe('executable examples in docs/spec/filters.md', () => {
  it('has examples', () => expect(examples.length).toBeGreaterThanOrEqual(6));

  it.each(examples.map((e) => [e.text, e.expected] as const))('[FILT-04] %s', async (text, expected) => {
    const r = parseFilter(text, schema.filter);
    if (!r.ok) throw new Error(`${text}: ${r.error.message}`);
    const names = (await queryTasks(ctx, schema, { filter: r.filter })).map((t) => seeded.nameOf(t.id)).sort();
    expect(names).toEqual([...expected].sort());
  });
});
