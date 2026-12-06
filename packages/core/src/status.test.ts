import { describe, expect, it } from 'vitest';
import { queryTasks } from './query';
import { readStatus, statusIs, statusOf } from './status';
import { createTestCore, writtenElsewhere } from './testing';

describe('how a stored status reads (ADR 113)', () => {
  it('[DATA-06] done only when it is done; anything else, nothing included, reads as open', () => {
    expect([statusOf('done'), statusOf('open'), statusOf('cancelled'), statusOf(null), statusOf(undefined)]).toEqual([
      'done',
      'open',
      'open',
      'open',
      'open',
    ]);
  });

  it('[DATA-06] the SQL says the same, null-safe, with or without a table alias', () => {
    expect(statusIs('done')).toBe("status IS 'done'");
    expect(statusIs('open', 'c')).toBe("c.status IS NOT 'done'");
    expect(readStatus('t')).toBe("CASE WHEN t.status IS 'done' THEN 'done' ELSE 'open' END");
  });

  it('[DATA-06] a task with a stray status reads as open, its completed_at as stored (ADR 251)', async () => {
    const t = createTestCore();
    const id = await t.task({ title: 'Plan trip' });
    await writtenElsewhere(t, 'task', id, { status: 'cancelled', completed_at: '2026-09-27T08:00:00.000Z' });
    const schema = await t.schema();
    const [row] = await queryTasks(t.ctx, schema, { ids: [id] });
    expect(row).toMatchObject({ status: 'open', completed_at: '2026-09-27T08:00:00.000Z' }); // tasks_v's, which filters read
  });
});
