import { describe, expect, it } from 'vitest';
import { DEMO_TASKS, MOVE_HOUSE_TASKS, demoDate, demoExport } from './demo-account';

describe('the quickstart’s demo account', () => {
  it('reads its date words against the recording day as the app’s pickers do', () => {
    // Wednesday 2 December 2026
    expect(['today', 'tomorrow', 'friday', 'tuesday'].map((w) => demoDate(w, '2026-12-02'))).toEqual([
      '2026-12-02',
      '2026-12-03',
      '2026-12-04',
      '2026-12-08',
    ]);
    expect(() => demoDate('soonish', '2026-12-02')).toThrow('isn');
  });

  it('exports the storyboard’s projects, their dates from the recording day, Energy, the tags and the repeat', async () => {
    const file = await demoExport('2026-12-02');
    const tasks = file.tables.task ?? [];
    const byTitle = (t: string) => tasks.find((r) => r.title === t);
    expect(tasks.map((r) => r.title).sort()).toEqual(DEMO_TASKS.map((t) => t.title).sort());
    expect(byTitle('Order the cabinets')?.deadline).toBe('2026-12-04');
    expect(byTitle('Renew car insurance')?.due_date).toBe('2026-12-08');
    expect(byTitle('Choose the tiles')?.parent_id).toBe(byTitle('Renovate the kitchen')?.id);
    expect(String(byTitle('Water the plants')?.recurrence)).toContain('INTERVAL=3');
    expect(byTitle('Build a herb garden')?.someday).toBe(1);
    expect((file.tables.property_def ?? []).map((p) => p.name)).toEqual(['Energy']);
    expect(new Set((file.tables.task_tag ?? []).map((t) => t.tag))).toEqual(new Set(['calls', 'errands']));
    expect((file.tables.view ?? []).length).toBeGreaterThan(0); // a new account's views come with it
  });

  it('pins a task as a view named after it, open tasks under it; refuses to pin one it doesn’t hold', async () => {
    const file = await demoExport('2026-12-02', MOVE_HOUSE_TASKS, ['Move house']);
    const view = (file.tables.view ?? []).find((v) => v.name === 'Move house');
    expect(view?.pinned).toBe(1);
    expect(String(view?.filter)).toContain('under');
    const byTitle = (t: string) => (file.tables.task ?? []).find((r) => r.title === t);
    expect(byTitle('Move the internet contract')?.deadline).toBe('2026-12-04');
    await expect(demoExport('2026-12-02', MOVE_HOUSE_TASKS, ['Nowhere'])).rejects.toThrow('no task');
  });

  it('refuses a subtask listed before its parent', async () => {
    await expect(demoExport('2026-12-02', [{ title: 'Child', parent: 'Parent' }])).rejects.toThrow('comes after');
  });
});
