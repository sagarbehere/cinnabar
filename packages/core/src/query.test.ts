import { describe, expect, expectTypeOf, it } from 'vitest';
import { decodeTaskRow, getTask, loadSchema, type DecodedTask } from './query';
import { testCore } from './testing';

describe('a decoded task (R-162)', () => {
  it('carries its built-in columns typed: text, or none; tags a list of text', async () => {
    const t = await testCore();
    const id = await t.task({ title: 'Plan trip', tags: ['travel'] });
    const task = (await getTask(t.ctx, await loadSchema(t.ctx), id))!;
    expect([task.title, task.notes, task.parent_id, task.do_date, task.tags]).toEqual([
      'Plan trip',
      null,
      null,
      null,
      ['travel'],
    ]);
    expect(typeof task.created_at).toBe('string');
    expectTypeOf(task.title).toEqualTypeOf<string>();
    expectTypeOf(task.created_at).toEqualTypeOf<string>();
    expectTypeOf(task.notes).toEqualTypeOf<string | null>();
    expectTypeOf(task.parent_id).toEqualTypeOf<string | null>();
    expectTypeOf(task.tags).toEqualTypeOf<readonly string[]>();
    expectTypeOf<DecodedTask['inbox']>().toEqualTypeOf<boolean>();
  });

  it('reads a stored value that isn’t text as none, a title as empty, and keeps only the tags that are text (lesson 6)', async () => {
    const t = await testCore();
    const row = {
      id: 'a',
      status: 'open',
      title: 5,
      notes: 42,
      parent_id: 7,
      created_at: null,
      tags: '[1, "travel", null]',
      ancestor_ids: null,
    };
    const task = decodeTaskRow(row, await loadSchema(t.ctx));
    expect([task.title, task.notes, task.parent_id, task.created_at, task.tags]).toEqual([
      '',
      null,
      null,
      '',
      ['travel'],
    ]);
  });
});
