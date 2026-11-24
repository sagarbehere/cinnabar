import { beforeEach, describe, expect, it } from 'vitest';
import { addedToText, destinationsOf, destinationText, type Destination } from './destinations';
import { createTestCore, type TestCore } from './testing';
import { seedNewAccount, getView, loadViews, type View } from './views';
import { builtinViewId } from './ids';

let t: TestCore;
let views: View[];
beforeEach(async () => {
  t = createTestCore();
  await seedNewAccount(t.ctx);
  views = await loadViews(t.ctx);
});
const named = (key: string) => getView(t.ctx, builtinViewId(t.ctx, key));
/** Each destination as the row's "→ …" shows it (today is Sun 27 Sep 2026). */
const shown = (m: Map<string, Destination>) =>
  Object.fromEntries([...m].map(([id, d]) => [id, destinationText(d, t.ctx.clock)]));

describe('[UI-42] where tasks that left a view went', () => {
  it('[UI-42] the first other view in sidebar order each matches, with its do date, or none', async () => {
    const later = await t.task({ title: 'Later', do_date: '2026-12-01' });
    const done = await t.task({ title: 'Done', status: 'done' });
    const s = await t.schema();
    const found = await destinationsOf(t.ctx, s, [later, done], { views, from: await named('inbox'), narrowed: false });
    expect(shown(found)).toEqual({ [later]: 'Upcoming · Tue 1 Dec', [done]: 'Logbook' });
    const nowhere = await destinationsOf(t.ctx, s, [later], { views: [], from: undefined, narrowed: false });
    expect(shown(nowhere)).toEqual({ [later]: 'no view' });
  });

  it('[UI-42] never the view the task left', async () => {
    const later = await t.task({ title: 'Later', do_date: '2026-12-01' });
    const upcoming = await named('upcoming');
    const found = await destinationsOf(t.ctx, await t.schema(), [later], {
      views: [upcoming],
      from: upcoming,
      narrowed: false,
    });
    expect(shown(found)).toEqual({ [later]: 'no view' });
  });

  it('[UI-59] a task still in the view it left, only narrowed away by the quick filter, says so', async () => {
    const later = await t.task({ title: 'Later', do_date: '2026-12-01' });
    const upcoming = await named('upcoming');
    const found = await destinationsOf(t.ctx, await t.schema(), [later], { views, from: upcoming, narrowed: true });
    expect(shown(found)).toEqual({ [later]: 'hidden by the quick filter' });
  });

  it('[UI-59] [VIEW-18] ADR 212 decision 17: so does a view whose grouping alone is gone, as its list still shows its tasks', async () => {
    const later = await t.task({ title: 'Later', do_date: '2026-12-01' });
    const upcoming = { ...(await named('upcoming')), group_by: { by: 'field', field: 'gone' } };
    const found = await destinationsOf(t.ctx, await t.schema(), [later], { views, from: upcoming, narrowed: true });
    expect(shown(found)).toEqual({ [later]: 'hidden by the quick filter' });
  });

  it('[PROP-18] a view that needs repair is skipped', async () => {
    const later = await t.task({ title: 'Later', do_date: '2026-12-01' });
    const upcoming = await named('upcoming');
    const broken = {
      ...upcoming,
      id: 'broken',
      name: 'Broken',
      filter: { all: [upcoming.filter, { field: 'gone', op: 'eq' as const, value: 'x' }] },
    };
    const found = await destinationsOf(t.ctx, await t.schema(), [later], {
      views: [broken, upcoming],
      from: undefined,
      narrowed: false,
    });
    expect(shown(found)).toEqual({ [later]: 'Upcoming · Tue 1 Dec' });
  });
});

describe('[UI-42] the toast when a new task’s countdown ends', () => {
  it('[UI-42] names the destination as the row showed it', async () => {
    const later = await t.task({ title: 'Later', do_date: '2026-12-01' });
    const found = await destinationsOf(t.ctx, await t.schema(), [later], {
      views,
      from: await named('inbox'),
      narrowed: false,
    });
    expect(addedToText(destinationText(found.get(later) ?? { kind: 'none' }, t.ctx.clock))).toBe(
      'Added to Upcoming · Tue 1 Dec',
    );
    expect(addedToText(destinationText({ kind: 'none' }, t.ctx.clock))).toBe('Added to no view');
  });
});
