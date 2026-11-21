// [DATA-43] R-459: a task's timestamps are read only when they hold an instant, on both adapters (Evolu keeps a synced
// number as `12345.0`, the test adapter as `12345`), so the compiled filter and the evaluator agree.
import { DATE_GROUPS, evaluateFilter, parseFilter } from '@cinnabar/filter';
import { SCHEMA } from '@cinnabar/storage';
import { FIXTURE_TODAY } from '@cinnabar/filter/testing';
import { describe, expect, it } from 'vitest';
import { completeTasks, deleteTasks } from './operations/tasks';
import { listTrash } from './trash';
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
    const daily = await t.task({ title: 'Watered' });
    await runOp(t, completeTasks, { ids: [daily] });
    await writtenElsewhere(t, 'task', daily, { completed_at: FIXTURE_TODAY }); // text, but a date, not an instant
    const s = await t.schema();
    const rows = await queryTasks(t.ctx, s, {});
    const row = rows.find((r) => r.id === id)!;
    for (const c of TASK_TIMESTAMPS) expect(row[c], c).toBeNull();
    expect(rows.find((r) => r.id === daily)?.completed_at).toBeNull();
    for (const text of ['completed < now', 'completed <= now-1m', 'completed < today']) {
      const r = parseFilter(text, s.filter);
      if (!r.ok) throw new Error(r.error.message);
      const bySql = (await queryTasks(t.ctx, s, { filter: r.filter })).map((x) => x.title).sort();
      expect(
        rows
          .filter((x) => evaluateFilter(r.filter, x, s.compile))
          .map((x) => x.title)
          .sort(),
        text,
      ).toEqual(bySql);
      expect(bySql, text).not.toContain('Filed taxes');
      expect(bySql, text).not.toContain('Watered');
    }
    expect((await queryTasks(t.ctx, s, {})).find((r) => r.id === kept)?.completed_at).toEqual(expect.any(String)); // a text one still reads
  });

  it('[UI-63] [DATA-43] R-479: the Trash lists a deletion time that isn’t an instant as none', async () => {
    t = await testCore();
    const id = await t.task({ title: 'Old draft' });
    await runOp(t, deleteTasks, { ids: [id] });
    await writtenElsewhere(t, 'task', id, { deleted_at: FIXTURE_TODAY });
    expect((await listTrash(t.ctx)).find((i) => i.id === id)?.deletedAt).toBeNull();
  });

  it('[DATA-43] every timestamp column of a task is read as an instant, or is named here with why it isn’t (review F1 of ff41d4b)', () => {
    const OTHERWISE: Record<string, string> = {
      created_at: 'a stamped field every reader reads as text',
      purged_at: 'never in tasks_v: only live rows are',
      ...Object.fromEntries(
        Object.values(DATE_GROUPS).flatMap((g) =>
          'at' in g ? [[g.at, 'a fixed time’s instant, read with its group (storedInstantSql)']] : [],
        ),
      ),
    };
    const timestamps = Object.keys(SCHEMA.task).filter((c) => c.endsWith('_at'));
    expect(timestamps.filter((c) => !(TASK_TIMESTAMPS as readonly string[]).includes(c) && !(c in OTHERWISE))).toEqual(
      [],
    );
  });
});
