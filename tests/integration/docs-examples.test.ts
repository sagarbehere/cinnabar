import { readFileSync } from 'node:fs';
import { beforeAll, describe, expect, it } from 'vitest';
import { parseFilter } from '../../packages/filter/src/index';
import { createContext, type CoreContext } from '../../packages/core/src/context';
import { loadSchema, queryTasks, type Schema } from '../../packages/core/src/query';
import { createSqliteAdapter } from '../../packages/storage/src/sqlite-adapter';
import { FIXTURE_TODAY, loadFixture } from '../fixtures/dataset';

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
beforeAll(async () => {
  const storage = createSqliteAdapter();
  ctx = createContext({ storage, device: 'mac-studio', clock: { now: () => '2026-09-27T09:00:00.000Z', today: () => FIXTURE_TODAY }, logger: { warn: () => {} } });
  await loadFixture(storage);
  schema = await loadSchema(ctx);
});

describe('executable examples in docs/spec/filters.md', () => {
  it('has examples', () => expect(examples.length).toBeGreaterThanOrEqual(6));

  it.each(examples.map((e) => [e.text, e.expected] as const))('[FILT-04] %s', async (text, expected) => {
    const r = parseFilter(text, schema.filter);
    if (!r.ok) throw new Error(`${text}: ${r.error.message}`);
    const ids = (await queryTasks(ctx, schema, { filter: r.filter })).map((t) => t.id).sort();
    expect(ids).toEqual([...expected].sort());
  });
});
