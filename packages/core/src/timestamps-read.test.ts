// [DATA-43] R-459: a task's timestamps are read only when they hold an instant, on both adapters (Evolu keeps a synced
// number as `12345.0`, the test adapter as `12345`), so the compiled filter and the evaluator agree.
import { evaluateFilter, parseFilter } from '@cinnabar/filter';
import { describe, expect, it } from 'vitest';
import { completeTasks } from './operations/tasks';
import { queryTasks } from './query';
import { TASK_TIMESTAMPS } from './tasks-view';
import { runOp, testCore, writtenElsewhere, type TestCore } from './testing';

let t: TestCore;

describe('a timestamp stored as a number (R-459)', () => {
  it('[DATA-43] reads as not set in the view, and `completed < now` matches it nowhere, compiled or evaluated', async () => {
    t = await testCore();
    const id = await t.task({ title: 'Filed taxes' });
    const kept = await t.task({ title: 'Paid rent' });
    await runOp(t, completeTasks, { ids: [id, kept] });
    await writtenElsewhere(t, 'task', id, Object.fromEntries(TASK_TIMESTAMPS.map((c) => [c, 12345])));
    const s = await t.schema();
    const rows = await queryTasks(t.ctx, s, {});
    const row = rows.find((r) => r.id === id)!;
    for (const c of TASK_TIMESTAMPS) expect(row[c], c).toBeNull();
    for (const text of ['completed < now', 'completed <= now-1m', 'completed < today']) {
      const r = parseFilter(text, s.filter);
      if (!r.ok) throw new Error(r.error.message);
      const bySql = (await queryTasks(t.ctx, s, { filter: r.filter })).map((x) => x.title).sort();
      expect(rows.filter((x) => evaluateFilter(r.filter, x, s.compile)).map((x) => x.title).sort(), text).toEqual(bySql);
      expect(bySql, text).not.toContain('Filed taxes');
    }
    expect((await queryTasks(t.ctx, s, {})).find((r) => r.id === kept)?.completed_at).toEqual(expect.any(String)); // a text one still reads
  });
});
