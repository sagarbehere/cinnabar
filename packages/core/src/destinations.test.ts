import { beforeEach, describe, expect, it } from 'vitest';
import { destinationsOf } from './destinations';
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
const shown = (m: Map<string, Awaited<ReturnType<typeof destinationsOf>> extends Map<string, infer D> ? D : never>) =>
  Object.fromEntries([...m].map(([id, d]) => [id, d.kind === 'view' ? `${d.view.name}${d.doDate ? ` · ${d.doDate}` : ''}` : d.kind]));

describe('[UI-42] where tasks that left a view went', () => {
  it('[UI-42] the first other view in sidebar order each matches, with its do date, or none', async () => {
    const later = await t.task({ title: 'Later', do_date: '2026-12-01' });
    const done = await t.task({ title: 'Done', status: 'done' });
    const s = await t.schema();
    const found = await destinationsOf(t.ctx, s, [later, done], { views, from: await named('inbox'), narrowed: false });
    expect(shown(found)).toEqual({ [later]: 'Upcoming · 2026-12-01', [done]: 'Logbook' });
    const nowhere = await destinationsOf(t.ctx, s, [later], { views: [], from: undefined, narrowed: false });
    expect(shown(nowhere)).toEqual({ [later]: 'none' });
  });

  it('[UI-42] never the view the task left', async () => {
    const later = await t.task({ title: 'Later', do_date: '2026-12-01' });
    const upcoming = await named('upcoming');
    const found = await destinationsOf(t.ctx, await t.schema(), [later], { views: [upcoming], from: upcoming, narrowed: false });
    expect(shown(found)).toEqual({ [later]: 'none' });
  });

  it('[UI-59] a task still in the view it left, only narrowed away by the quick filter, says so', async () => {
    const later = await t.task({ title: 'Later', do_date: '2026-12-01' });
    const upcoming = await named('upcoming');
    const found = await destinationsOf(t.ctx, await t.schema(), [later], { views, from: upcoming, narrowed: true });
    expect(shown(found)).toEqual({ [later]: 'quick' });
  });

  it('[PROP-18] a view that needs repair is skipped', async () => {
    const later = await t.task({ title: 'Later', do_date: '2026-12-01' });
    const upcoming = await named('upcoming');
    const broken = { ...upcoming, id: 'broken', name: 'Broken', filter: { all: [upcoming.filter, { field: 'gone', op: 'eq' as const, value: 'x' }] } };
    const found = await destinationsOf(t.ctx, await t.schema(), [later], { views: [broken, upcoming], from: undefined, narrowed: false });
    expect(shown(found)).toEqual({ [later]: 'Upcoming · 2026-12-01' });
  });
});
