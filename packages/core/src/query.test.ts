import { describe, expect, it } from 'vitest';
import { getTask, loadSchema } from './query';
import { testCore } from './testing';

describe('a decoded task (R-162)', () => {
  it('carries its built-in columns typed: text, or none; tags a list of text', async () => {
    const t = await testCore();
    const id = await t.task({ title: 'Plan trip', tags: ['travel'] });
    const task = (await getTask(t.ctx, await loadSchema(t.ctx), id))!;
    expect([task.title, task.notes, task.parent_id, task.do_date, task.tags]).toEqual(['Plan trip', null, null, null, ['travel']]);
    expect(typeof task.created_at).toBe('string');
  });

});
