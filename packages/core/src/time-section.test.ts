import { parseFilter, type Filter } from '@cinnabar/filter';
import type { Row } from '@cinnabar/storage';
import { beforeEach, describe, expect, it } from 'vitest';
import { zonedInstant } from './clock';
import { displayOutline } from './display';
import { createDefaultRegistry } from './commands/defaults';
import { dropTasks, indentTasks } from './operations/tasks';
import { inTx } from './tx';
import { drawnAboveAll, drawnNeighbour, drawnTimedAll, type DrawnRow } from './drawn';
import { sortingOf, sortProblems } from './sorting';
import { fixedClock, liveTasks, testCore, writtenElsewhere, type ElsewhereWrite, type TestCore } from './testing';
import { sectionTime } from './time-section';

// [VIEW-20] ADR 203: in a view sorted by hand with "Times first", the open matches at a set time today of their own come first,
// flat, by their time in the switch's direction; nothing is written for it.

const TODAY = '2026-11-09';
const VIEWER = 'America/Los_Angeles';
let t: TestCore;
beforeEach(async () => {
  t = await testCore({ clock: fixedClock(TODAY, VIEWER) });
});

const id = (name: string) => t.storage.idFromString(`time-section ${name}`);
const task = (name: string, order: string, values: Row = {}): ElsewhereWrite => ({
  table: 'task',
  id: id(name),
  values: { title: name, status: 'open', order_key: order, parent_id: null, ...values },
});
const due = (date: string, time: string, zone = VIEWER): Row => ({
  due_date: date,
  due_time: time,
  due_zone: zone,
  due_at: zonedInstant(date, time, zone),
});
const filterOf = (text: string): Filter => {
  const r = parseFilter(text, { properties: [] });
  if (!r.ok) throw new Error(r.error.message);
  return r.filter;
};

async function layout(times: 'asc' | 'desc' | undefined, filter = 'open') {
  const byTitle = new Map((await liveTasks(t)).map((r) => [r.id, r.title]));
  const outline = await displayOutline(t.ctx, await t.schema(), filterOf(filter), 'context', {
    sort: times ? { kind: 'manual', times } : { kind: 'manual' },
  });
  return {
    outline,
    rows: outline.items.map(
      (i) => `${i.timed ? '@' : ''}${' '.repeat(i.depth)}${byTitle.get(i.id)}${i.dimmed ? ' (dimmed)' : ''}`,
    ),
  };
}

describe('times first in a view sorted by hand (ADR 203)', () => {
  it('[VIEW-20] the tasks at a set time today come first, by their time, earliest first or latest; equal times in the tree’s order; the rest as by hand', async () => {
    await writtenElsewhere(t, [
      task('untimed today', 'a0', { do_date: TODAY }),
      task('do 14:00', 'a1', { do_date: TODAY, do_time: '14:00' }),
      task('due 09:30', 'a2', due(TODAY, '09:30')),
      task('both, do 16:00 due 08:00', 'a3', { do_date: TODAY, do_time: '16:00', ...due(TODAY, '08:00') }),
      task('tomorrow 07:00', 'a4', { do_date: '2026-11-10', do_time: '07:00' }),
      task('deadline 06:00', 'a5', {
        deadline: TODAY,
        deadline_time: '06:00',
        deadline_zone: VIEWER,
        deadline_at: zonedInstant(TODAY, '06:00', VIEWER),
      }),
      task('also 09:30', 'a6', { do_date: TODAY, do_time: '09:30' }),
      task('done 07:00', 'a7', {
        do_date: TODAY,
        do_time: '07:00',
        status: 'done',
        completed_at: '2026-11-09T10:00:00.000Z',
      }),
    ]);
    expect((await layout('asc', '')).rows).toEqual([
      '@both, do 16:00 due 08:00',
      '@due 09:30',
      '@also 09:30',
      '@do 14:00', // the earlier of do and due; a tie in the tree's order
      'untimed today',
      'tomorrow 07:00',
      'deadline 06:00',
      'done 07:00', // a deadline's time, another day's, a done task's: not at a set time
    ]);
    expect((await layout('desc', '')).rows.slice(0, 4)).toEqual([
      '@do 14:00',
      '@due 09:30',
      '@also 09:30',
      '@both, do 16:00 due 08:00',
    ]);
    expect((await layout(undefined, '')).rows.filter((r) => r.startsWith('@'))).toEqual([]); // off: as by hand
    expect((await layout('asc', '')).outline.count).toBe(8);
  });

  it('[VIEW-20] D116: a task at a set time of its own is shown there once, with its parent’s hint; a subtask inheriting the time is not, and shows below under it, dimmed', async () => {
    await writtenElsewhere(t, [
      task('parent', 'a0', { ...due(TODAY, '17:00') }),
      task('child', 'a0', { parent_id: id('parent') }), // inherits the due time (due is inherited by default)
      task('timed child', 'a1', { parent_id: id('parent'), do_date: TODAY, do_time: '10:00' }),
    ]);
    const { outline, rows } = await layout('asc', 'open & (do <= today | due <= today)');
    expect(rows).toEqual(['@timed child', '@parent', 'parent (dimmed)', ' child']);
    expect(outline.items[0]?.breadcrumbIds).toEqual([id('parent')]);
  });

  it('[VIEW-20] [VIEW-18] B-168: in a grouped view a section row says the group its task is in by its value, though the section draws it in none; ungrouped, none', async () => {
    await writtenElsewhere(t, [
      task('due 09:30', 'a0', due(TODAY, '09:30')),
      task('do 10:00 tomorrow due', 'a1', { do_date: TODAY, do_time: '10:00', ...due('2026-11-10', '12:00') }),
      task('do 11:00 no due', 'a2', { do_date: TODAY, do_time: '11:00' }),
    ]);
    const filter = filterOf('open');
    const grouped = await displayOutline(t.ctx, await t.schema(), filter, 'context', {
      sort: { kind: 'manual', times: 'asc' },
      grouping: { date: 'due_date' },
    });
    const section = grouped.items.filter((i) => i.timed);
    expect(section.map((i) => [i.id, i.taskGroup])).toEqual([
      [id('due 09:30'), TODAY],
      [id('do 10:00 tomorrow due'), '2026-11-10'],
      [id('do 11:00 no due'), null],
    ]);
    expect(grouped.items.filter((i) => !i.timed)).toEqual([]); // D117: none drawn below, so the section's row is the only one to read
    const plain = await displayOutline(t.ctx, await t.schema(), filter, 'context', {
      sort: { kind: 'manual', times: 'asc' },
    });
    expect(plain.items.map((i) => i.taskGroup)).toEqual([undefined, undefined, undefined]);
  });

  it('[VIEW-20] [UI-17] [CMD-33] review F2 of dad6576: a task leaving that was drawn in the section stays there at its time, done or moved to another day, and isn’t counted', async () => {
    await writtenElsewhere(t, [
      task('done 09:00', 'a0', {
        do_date: TODAY,
        do_time: '09:00',
        status: 'done',
        completed_at: '2026-11-09T17:00:00.000Z',
      }),
      task('moved to tomorrow', 'a1', { do_date: '2026-11-10', do_time: '11:00' }),
      task('still 10:00', 'a2', { do_date: TODAY, do_time: '10:00' }),
    ]);
    const byTitle = new Map((await liveTasks(t)).map((r) => [r.id, r.title]));
    const outline = await displayOutline(t.ctx, await t.schema(), filterOf('open & do <= today'), 'context', {
      sort: { kind: 'manual', times: 'asc' },
      lingering: new Set([id('done 09:00'), id('moved to tomorrow')]),
      lingeringTimes: new Map([
        [id('done 09:00'), '09:00'],
        [id('moved to tomorrow'), '11:00'],
      ]),
    });
    expect(outline.items.map((i) => `${i.timed ? '@' : ''}${byTitle.get(i.id)} ${i.time ?? ''}`.trim())).toEqual([
      '@done 09:00 09:00',
      '@still 10:00 10:00',
      '@moved to tomorrow 11:00',
    ]);
    expect(outline.count).toBe(1);
  });

  it('[VIEW-20] review F1 of dad6576: equal times in the tree’s order across deep branches, each row walked once', async () => {
    const rows: ElsewhereWrite[] = [task('area', 'a0'), task('project', 'a0', { parent_id: id('area') })];
    for (let i = 0; i < 300; i++)
      rows.push(
        task(`t${String(i).padStart(3, '0')}`, `a${String(i).padStart(3, '0')}`, {
          parent_id: id('project'),
          do_date: TODAY,
          do_time: '09:00',
        }),
      );
    rows.push(task('loose', 'a1', { do_date: TODAY, do_time: '09:00' }));
    await writtenElsewhere(t, rows);
    const started = performance.now();
    const section = (await layout('asc')).rows.filter((r) => r.startsWith('@'));
    expect(performance.now() - started).toBeLessThan(2_000); // was over a second for this shape alone, and n³ beyond
    expect(section.slice(0, 2)).toEqual(['@t000', '@t001']);
    expect(section.at(-1)).toBe('@loose'); // after the area's branch, as the tree orders top-level tasks
  });

  it('[VIEW-20] a time today is read as shown ([DATA-48]): a fixed due time on its instant’s local day', async () => {
    await writtenElsewhere(t, [
      task('kolkata, 18:30 here', 'a0', due('2026-11-10', '08:00', 'Asia/Kolkata')), // the 9th in Los Angeles
      task('kolkata, the 10th here too', 'a1', due('2026-11-10', '23:00', 'Asia/Kolkata')),
    ]);
    expect((await layout('asc')).rows).toEqual(['@kolkata, 18:30 here', 'kolkata, the 10th here too']);
  });

  it('[VIEW-20] the section’s time: the earlier of do and due today with a time, else none', () => {
    const at = (day: string, time: string | null) => ({ day: day as typeof TODAY, time });
    expect(sectionTime(at(TODAY, '16:00'), at(TODAY, '08:00'), TODAY)).toBe('08:00');
    expect(sectionTime(at(TODAY, null), at('2026-11-10', '08:00'), TODAY)).toBeNull();
    expect(sectionTime(null, undefined, TODAY)).toBeNull();
  });

  it('[VIEW-20] the switch is part of the sort: read as stored, a direction it doesn’t know needing repair as an unreadable sort', () => {
    expect(sortingOf({ sort: { kind: 'manual', times: 'desc' } })).toEqual({ kind: 'manual', times: 'desc' });
    expect(sortingOf({ sort: { kind: 'manual' } })).toEqual({ kind: 'manual' });
    expect(sortingOf({ sort: { kind: 'manual', times: 'soon' } })).toEqual({ kind: 'manual' });
    expect(sortProblems({ sort: { kind: 'manual', times: 'soon' } })).toHaveLength(1);
  });

  it('[VIEW-20] [CMD-08] review F3 of dad6576: Indent puts a task drawn in the section under its previous sibling in the tree, not under the row drawn above it', async () => {
    await writtenElsewhere(t, [
      task('first', 'a0'),
      task('earlier time', 'a1', { do_date: TODAY, do_time: '08:00' }),
      task('timed', 'a2', { do_date: TODAY, do_time: '09:00' }),
    ]);
    const drawn: DrawnRow[] = [
      { kind: 'section' },
      { kind: 'task', id: id('earlier time'), depth: 0, timed: true },
      { kind: 'task', id: id('timed'), depth: 0, timed: true },
      { kind: 'task', id: id('first'), depth: 0 },
    ];
    await inTx(t.ctx, (tx) => indentTasks(tx, t.ctx, { ids: [id('timed')], drawn }));
    const parentOf = new Map((await liveTasks(t)).map((r) => [r.title, r.parent_id]));
    expect(parentOf.get('timed')).toBe(id('earlier time')); // its sibling above in the tree (a1 before a2), which here is also drawn above
    await inTx(t.ctx, (tx) => indentTasks(tx, t.ctx, { ids: [id('earlier time')], drawn }));
    expect(new Map((await liveTasks(t)).map((r) => [r.title, r.parent_id])).get('earlier time')).toBe(id('first')); // drawn first in the section, but under “first” in the tree
  });

  it('[VIEW-20] [CMD-08] review N1 of e5399a9: indented with a task below it in the tree that is selected too, a section task goes under the task above both, not under the other', async () => {
    await writtenElsewhere(t, [
      task('P', 'a0'),
      task('S', 'a0', { parent_id: id('P') }),
      task('X', 'a1', { parent_id: id('P') }),
      task('T', 'a2', { parent_id: id('P'), do_date: TODAY, do_time: '09:00' }),
    ]);
    const drawn: DrawnRow[] = [
      { kind: 'section' },
      { kind: 'task', id: id('T'), depth: 0, timed: true },
      { kind: 'task', id: id('P'), depth: 0 },
      { kind: 'task', id: id('S'), depth: 1 },
      { kind: 'task', id: id('X'), depth: 1 },
    ];
    await inTx(t.ctx, (tx) => indentTasks(tx, t.ctx, { ids: [id('X'), id('T')], drawn }));
    const parentOf = new Map((await liveTasks(t)).map((r) => [r.title, r.parent_id]));
    expect([parentOf.get('X'), parentOf.get('T')]).toEqual([id('S'), id('S')]);
  });

  it('[VIEW-20] [TREE-06] review D1 of a5218e7: a section task dropped only changes its parent; another task dropped beside a section task’s own row in the tree lands there as placed', async () => {
    await writtenElsewhere(t, [
      task('timed', 'a0', { do_date: TODAY, do_time: '09:00' }),
      task('plain', 'a1'),
      task('other', 'a2'),
    ]);
    // the section, then the tree: "timed" also drawn there, as context of a match below it would draw it
    const drawn: DrawnRow[] = [
      { kind: 'section' },
      { kind: 'task', id: id('timed'), depth: 0, timed: true },
      { kind: 'task', id: id('timed'), depth: 0 },
      { kind: 'task', id: id('plain'), depth: 0 },
      { kind: 'task', id: id('other'), depth: 0 },
    ];
    const view = { sort: { kind: 'manual', times: 'asc' } };
    const placed = async () =>
      (await liveTasks(t)).map((r) => [
        r.title,
        r.parent_id === null ? null : r.parent_id === id('plain') ? 'plain' : 'timed',
        r.order_key,
      ]);
    await inTx(
      t.ctx,
      async (tx) =>
        void (await dropTasks(tx, t.ctx, {
          ids: [id('other')],
          target: id('timed'),
          placement: 'before',
          view,
          drawn,
        })),
    );
    const before = new Map((await placed()).map(([title, parent, key]) => [title, { parent, key }]));
    expect(before.get('other')?.parent).toBeNull(); // a sibling, before "timed" in the tree
    expect(String(before.get('other')?.key) < String(before.get('timed')?.key)).toBe(true);
    await inTx(
      t.ctx,
      async (tx) =>
        void (await dropTasks(tx, t.ctx, {
          ids: [id('timed')],
          target: id('plain'),
          placement: 'before',
          view,
          drawn,
        })),
    );
    expect(new Map((await placed()).map(([title, parent]) => [title, parent])).get('timed')).toBe('plain'); // dragged from the section: inside
  });

  it('[VIEW-20] [CMD-09] ⌥↑ ⌥↓ aren’t offered for a task drawn in the section; for one below it, they are', () => {
    const registry = createDefaultRegistry();
    const drawn: DrawnRow[] = [
      { kind: 'section' },
      { kind: 'task', id: 'a', depth: 0, timed: true },
      { kind: 'task', id: 'c', depth: 0 },
      { kind: 'task', id: 'd', depth: 0 },
    ];
    const offered = (id: string) =>
      registry
        .get('task.moveDown')
        ?.when?.({ view: { sort: { kind: 'manual', times: 'asc' } }, selection: [id], drawn } as never);
    expect([offered('a'), offered('c')]).toEqual([false, true]);
  });

  it('[VIEW-20] [CMD-09] [CMD-08] a section row moves by none of the drawn-row moves, and bounds them as a heading does', () => {
    const drawn: DrawnRow[] = [
      { kind: 'section' },
      { kind: 'task', id: 'a', depth: 0, timed: true },
      { kind: 'task', id: 'b', depth: 0, timed: true },
      { kind: 'task', id: 'c', depth: 0 },
      { kind: 'task', id: 'd', depth: 0 },
    ];
    expect([...drawnTimedAll([...drawn, { kind: 'task', id: 'a', depth: 1 }])]).toEqual(['a', 'b']); // by the first row each is drawn at
    expect([drawnNeighbour(drawn, 'b', -1, new Set()), drawnNeighbour(drawn, 'a', 1, new Set())]).toEqual([null, null]);
    expect([drawnNeighbour(drawn, 'c', -1, new Set()), drawnNeighbour(drawn, 'd', -1, new Set())]).toEqual([null, 'c']);
    expect(Object.fromEntries(drawnAboveAll(drawn, new Set()))).toEqual({ a: null, b: null, c: null, d: 'c' });
  });
});
